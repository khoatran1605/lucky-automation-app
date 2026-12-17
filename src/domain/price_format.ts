/**
 * Reading and writing prices inside existing flyer text.
 *
 * Prices are handled as whole cents to avoid floating point errors. Writing
 * a price never rebuilds a text: it replaces the number inside the text the
 * flyer already has, so "Reg. $4.99", "$3", "99¢" or "3.99/lb" keep their
 * wording, currency sign and unit.
 */

/** Largest price accepted, in cents ($9,999.99). */
export const MAX_PRICE_CENTS = 999_999;

export type PriceInputError =
  "empty" | "invalid" | "too_many_decimals" | "too_large";

export type ParseResult<T, E> =
  { ok: true; value: T } | { ok: false; error: E };

/**
 * Parses a price typed by the user: "3.99", "$3.99", "3", ".99", "0.79" or
 * "79¢". Returns whole cents.
 */
export function parsePriceInput(
  input: string,
): ParseResult<number, PriceInputError> {
  const s = input.replace(/\s+/g, "");
  if (s === "") return { ok: false, error: "empty" };

  const centsOnly = /^(\d{1,2})¢$/.exec(s);
  if (centsOnly?.[1]) return { ok: true, value: Number(centsOnly[1]) };

  const m = /^\$?(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return { ok: false, error: "invalid" };
  const whole = m[1] ?? "";
  const fraction = m[2] ?? "";
  if (whole === "" && fraction === "") return { ok: false, error: "invalid" };
  if (fraction.length > 2) return { ok: false, error: "too_many_decimals" };
  if (whole.length > 7) return { ok: false, error: "too_large" };

  const cents =
    Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0") || "0");
  if (cents > MAX_PRICE_CENTS) return { ok: false, error: "too_large" };
  return { ok: true, value: cents };
}

/** 399 → "3.99" */
export function formatPrice(cents: number): string {
  return `${dollarsPart(cents)}.${centsPart(cents)}`;
}

/** 399 → "3" */
export function dollarsPart(cents: number): string {
  return String(Math.floor(cents / 100));
}

/** 399 → "99", 305 → "05" */
export function centsPart(cents: number): string {
  return String(cents % 100).padStart(2, "0");
}

/** A number found inside a text, as character offsets into that text. */
type NumberSpan = {
  index: number;
  length: number;
  digits: string;
  hasDecimals: boolean;
  /** "79¢": the span covers the digits and the cent sign. */
  centsOnly: boolean;
};

function numbersIn(text: string): NumberSpan[] {
  const spans: NumberSpan[] = [];
  const re = /\d+(?:\.\d{1,2}(?!\d))?/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const after = /^\s*¢/.exec(text.slice(m.index + m[0].length));
    const centsOnly = !m[0].includes(".") && after != null && m[0].length <= 2;
    spans.push({
      index: m.index,
      length: m[0].length + (centsOnly && after ? after[0].length : 0),
      digits: m[0],
      hasDecimals: m[0].includes("."),
      centsOnly,
    });
  }
  return spans;
}

/**
 * Finds the price inside a text. Prefers a number after "$", then a number
 * with decimals, then a "79¢" amount, then the only number in the text.
 * Returns undefined when it can't tell which number is the price
 * (e.g. "2 for 5").
 */
function findPriceSpan(text: string): NumberSpan | undefined {
  const spans = numbersIn(text);
  const afterDollar = spans.find((s) => /\$\s*$/.test(text.slice(0, s.index)));
  return (
    afterDollar ??
    spans.find((s) => s.hasDecimals) ??
    spans.find((s) => s.centsOnly) ??
    (spans.length === 1 ? spans[0] : undefined)
  );
}

/** Reads the price written in a text, in cents. */
export function readPriceFromText(text: string): number | undefined {
  const span = findPriceSpan(text);
  if (!span) return undefined;
  if (span.centsOnly) return Number(span.digits);
  const result = parsePriceInput(span.digits);
  return result.ok ? result.value : undefined;
}

/** True if the text holds a whole price with cents, like "$3.99". */
export function hasDecimalPrice(text: string): boolean {
  return findPriceSpan(text)?.hasDecimals ?? false;
}

function splice(text: string, index: number, length: number, insert: string) {
  return text.slice(0, index) + insert + text.slice(index + length);
}

/**
 * Writes a new price into a text that already holds one, keeping everything
 * around the number. Decimals are kept if the text had them, or added when
 * the new price has cents. Returns undefined when the text has no price.
 *
 * "Reg. $4.99" + 549 → "Reg. $5.49";  "$4" + 500 → "$5";  "79¢" + 49 → "49¢"
 */
export function rewritePriceText(
  text: string,
  cents: number,
): string | undefined {
  const span = findPriceSpan(text);
  if (!span) return undefined;
  if (span.centsOnly) {
    const replacement = cents < 100 ? `${cents}¢` : `$${formatPrice(cents)}`;
    return splice(text, span.index, span.length, replacement);
  }
  const replacement =
    span.hasDecimals || cents % 100 !== 0
      ? formatPrice(cents)
      : dollarsPart(cents);
  return splice(text, span.index, span.length, replacement);
}

function firstInteger(
  text: string,
): { index: number; digits: string } | undefined {
  const m = /\d+/.exec(text);
  return m ? { index: m.index, digits: m[0] } : undefined;
}

/** Reads the dollars from a dollars-only element such as "3" or "$3". */
export function readDollars(text: string): number | undefined {
  const n = firstInteger(text);
  return n ? Number(n.digits) : undefined;
}

/** Reads the cents from a cents-only element such as "99", ".99" or "99¢". */
export function readCents(text: string): number | undefined {
  const n = firstInteger(text);
  if (!n || n.digits.length > 2) return undefined;
  return Number(n.digits);
}

/** "$3" + 549 → "$5". Undefined if the text has no number. */
export function rewriteDollarsText(
  text: string,
  cents: number,
): string | undefined {
  const n = firstInteger(text);
  return n
    ? splice(text, n.index, n.digits.length, dollarsPart(cents))
    : undefined;
}

/** ".99" + 549 → ".49". Undefined if the text has no number. */
export function rewriteCentsText(
  text: string,
  cents: number,
): string | undefined {
  const n = firstInteger(text);
  return n
    ? splice(text, n.index, n.digits.length, centsPart(cents))
    : undefined;
}

// ---------------------------------------------------------------------------
// FOR quantity ("2 FOR", "3/")
// ---------------------------------------------------------------------------

export const MAX_QUANTITY = 99;

export function parseQuantityInput(
  input: string,
): ParseResult<number, "empty" | "invalid"> {
  const s = input.trim();
  if (s === "") return { ok: false, error: "empty" };
  if (!/^\d{1,2}$/.test(s)) return { ok: false, error: "invalid" };
  const n = Number(s);
  return n >= 1 && n <= MAX_QUANTITY
    ? { ok: true, value: n }
    : { ok: false, error: "invalid" };
}

export function readQuantity(text: string): number | undefined {
  return readDollars(text);
}

/** "2 FOR" + 3 → "3 FOR". Undefined if the text has no number. */
export function rewriteQuantityText(
  text: string,
  quantity: number,
): string | undefined {
  const n = firstInteger(text);
  return n
    ? splice(text, n.index, n.digits.length, String(quantity))
    : undefined;
}
