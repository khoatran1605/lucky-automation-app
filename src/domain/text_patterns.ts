/**
 * Text classification for supermarket flyer content (English and Chinese).
 */

export type TextClass =
  | "dollars" //   "3"            whole-dollar part of a split price
  | "cents" //     "99"           cents part of a split price
  | "price" //     "$3.99", "3.99", "99¢"
  | "regular" //   "Reg. $4.99", "原价 $4.99"
  | "for" //       "2 FOR", "2/", "3 for $5"
  | "unit" //      "/lb", "lb", "/kg", "ea", "/磅"
  | "size" //      "500g", "1.5L", "12 x 355ml"
  | "promo" //     "SALE", "SPECIAL", "特价", "BOGO"
  | "chinese" //   mostly CJK text
  | "english" //   Latin text
  | "other";

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;
const LATIN = /[A-Za-z]/g;

export const normalizeText = (text: string) => text.replace(/\s+/g, " ").trim();

export function cjkRatio(text: string): number {
  const compact = text.replace(/\s/g, "");
  if (!compact) return 0;
  return (compact.match(CJK)?.length ?? 0) / compact.length;
}

export const latinCount = (text: string) => text.match(LATIN)?.length ?? 0;

const UNIT_WORD =
  "(?:lb|lbs|kg|ea|each|pk|pc|pcs|100\\s?g|磅|斤|个|個|包|盒|箱|袋|只|隻)";

const PATTERNS: { cls: TextClass; re: RegExp }[] = [
  { cls: "regular", re: /\b(reg|regular|was)\b\.?|原价|原價/i },
  {
    cls: "for",
    re: /^\d+\s*(for|\/)\s*(\$\s*\d+([.,]\d{1,2})?)?$|^for$|\b\d+\s+for\b/i,
  },
  { cls: "unit", re: new RegExp(`^(\\/|per\\s+)?\\s*${UNIT_WORD}\\.?$`, "i") },
  { cls: "cents", re: /^\.?\d{2}$/ },
  { cls: "dollars", re: /^\$?\s*\d{1,3}\.?$/ },
  {
    cls: "price",
    re: /^\$?\s*\d{1,4}([.,]\d{2})\s*(\/\s*\S+)?$|^\d{1,3}\s*¢$|^\$\s*\d{1,4}$/,
  },
  {
    cls: "size",
    re: /\d+(\.\d+)?\s*(g|kg|mg|ml|l|lb|lbs|oz|fl\.?\s?oz|pk|pcs|ct|'s|克|毫升|升|磅)\b|\d+\s*[x×]\s*\d+/i,
  },
];

const STRONG_PROMO =
  /\b(sale|special|specials|bogo|clearance|save|off|deal|deals)\b|%|特价|特價|热卖|熱賣|超值|限量|买一送一|買一送一|新品/i;
const WEAK_PROMO = /\b(NEW|HOT|VALUE|BONUS|FREE|LIMIT|BEST|BUY)\b/;

/**
 * Badge wording is short. Words that also appear in product names ("New
 * Zealand Kiwi", "Free Range Eggs") only count when written in capitals.
 */
export function isPromoText(raw: string): boolean {
  const text = normalizeText(raw);
  const words = text.split(" ").length;
  if (words <= 4 && STRONG_PROMO.test(text)) return true;
  return words <= 3 && text === text.toUpperCase() && WEAK_PROMO.test(text);
}

/**
 * Classifies a piece of flyer text. The order of checks matters: specific
 * price fragments first, general language last.
 */
export function classifyText(raw: string): TextClass {
  const text = normalizeText(raw);
  if (!text) return "other";
  for (const { cls, re } of PATTERNS) {
    if (re.test(text)) return cls;
  }
  if (isPromoText(text)) return "promo";
  if (cjkRatio(text) >= 0.3) return "chinese";
  if (latinCount(text) >= 2) return "english";
  return "other";
}

/** True if `text` contains any of `keywords`, case-insensitively. */
export function containsKeyword(text: string, keywords: readonly string[]) {
  const lower = text.toLowerCase();
  return keywords.some(
    (k) => k.trim() && lower.includes(k.trim().toLowerCase()),
  );
}

/** Default words that mark a location-specific badge; editable per template. */
export const DEFAULT_LOCATION_KEYWORDS = [
  "calgary",
  "edmonton",
  "only at",
  "exclusive",
  "this location",
  "仅限",
  "僅限",
];
