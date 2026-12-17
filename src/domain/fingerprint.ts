import type { Box } from "./geometry";
import { center, distance, roundBox } from "./geometry";
import type { SlotCandidate } from "./detection";
import type { ElementKind, PageElement, PageSnapshot } from "./page_snapshot";
import type { TextClass } from "./text_patterns";
import { classifyText, normalizeText } from "./text_patterns";

/**
 * Describes a mapped element by what it looks like and where it sits in its
 * slot, so it can be found again in a later session or a copy of the design.
 * Element indexes are deliberately not stored: they change when layers are
 * reordered, added or removed.
 */
export type ElementFingerprint = {
  kind: ElementKind;
  /** Bounds relative to the slot box (0..1 inside it). */
  relBox: Box;
  /** Class of the text when mapped, for text elements. */
  textClass?: TextClass;
  /** The text when mapped (first 80 characters), for display and tie-breaks. */
  textSample?: string;
  /** Fill type, for rectangles and shapes. */
  fill?: "image" | "video" | "color";
  /** Whether the element was inside a group. */
  inGroup: boolean;
};

export type FingerprintMatch = {
  elementKey: string;
  /** 0..1 */
  score: number;
};

/** Scores at or above this are accepted without review. */
export const MATCH_ACCEPT = 0.7;
/** Scores between this and MATCH_ACCEPT are matched but need review. */
export const MATCH_REVIEW = 0.45;

export function fingerprintOf(
  el: PageElement,
  candidate: SlotCandidate,
): ElementFingerprint {
  const fill = el.fills?.[0]?.kind;
  return {
    kind: el.kind,
    relBox: roundBox(candidate.relBox, 4),
    textClass:
      el.kind === "text" ? classifyText(el.text?.plaintext ?? "") : undefined,
    textSample:
      el.kind === "text"
        ? normalizeText(el.text?.plaintext ?? "").slice(0, 80)
        : undefined,
    fill,
    inGroup: el.parentKey != null,
  };
}

/** Text classes that can stand in for each other when a template is reused. */
function compatibleClass(a: TextClass | undefined, b: TextClass | undefined) {
  if (a === b || a == null || b == null) return true;
  const numeric: TextClass[] = ["dollars", "cents"];
  const prices: TextClass[] = ["price", "regular"];
  const names: TextClass[] = ["english", "other"];
  return [numeric, prices, names].some((g) => g.includes(a) && g.includes(b));
}

/** Similarity of one candidate to a fingerprint, 0..1. */
export function similarity(
  fp: ElementFingerprint,
  el: PageElement,
  candidate: SlotCandidate,
): number {
  if (el.kind !== fp.kind) return 0;

  const d = distance(center(fp.relBox), center(candidate.relBox));
  const position = Math.max(0, 1 - d / 0.3);

  const ratio = (a: number, b: number) =>
    a > 0 && b > 0 ? Math.min(a, b) / Math.max(a, b) : 0.5;
  const size =
    (ratio(fp.relBox.width, candidate.relBox.width) +
      ratio(fp.relBox.height, candidate.relBox.height)) /
    2;

  // Content acts as a multiplier: a unit label must not stand in for cents
  // just because it sits nearby.
  let content = 1;
  if (el.kind === "text") {
    const cls = classifyText(el.text?.plaintext ?? "");
    content =
      cls === fp.textClass
        ? 1
        : compatibleClass(cls, fp.textClass)
          ? 0.85
          : 0.4;
  } else if (fp.fill) {
    content = el.fills?.[0]?.kind === fp.fill ? 1 : 0.5;
  }

  const grouping = (el.parentKey != null) === fp.inGroup ? 1 : 0.9;
  return (0.65 * position + 0.35 * size) * content * grouping;
}

/** Best match for a fingerprint among a slot's candidates, if any. */
export function matchFingerprint(
  fp: ElementFingerprint,
  snapshot: PageSnapshot,
  candidates: readonly SlotCandidate[],
  exclude: ReadonlySet<string> = new Set(),
): FingerprintMatch | undefined {
  let best: FingerprintMatch | undefined;
  for (const c of candidates) {
    if (exclude.has(c.elementKey)) continue;
    const el = snapshot.byKey.get(c.elementKey);
    if (!el) continue;
    const score = similarity(fp, el, c);
    if (score > 0 && (!best || score > best.score)) {
      best = { elementKey: c.elementKey, score: Math.round(score * 100) / 100 };
    }
  }
  return best && best.score >= MATCH_REVIEW ? best : undefined;
}
