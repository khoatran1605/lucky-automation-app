import type { Box } from "./geometry";
import { area, center, distance } from "./geometry";
import type { SlotCandidate, SlotDetection } from "./detection";
import type { PageElement, PageSnapshot } from "./page_snapshot";
import { textWithin } from "./page_snapshot";
import type { FieldRole } from "./roles";
import { roleAccepts } from "./roles";
import type { TextClass } from "./text_patterns";
import { classifyText, containsKeyword } from "./text_patterns";

export type SuggestionReason =
  | "image_fill"
  | "largest_image"
  | "split_price_large"
  | "split_price_small"
  | "combined_price"
  | "regular_label"
  | "strikethrough"
  | "secondary_price"
  | "for_pattern"
  | "unit_pattern"
  | "size_pattern"
  | "chinese_text"
  | "english_text"
  | "largest_text"
  | "promo_text"
  | "location_keyword"
  | "repeated_layout";

export type RoleSuggestion = {
  role: FieldRole;
  elementKey: string;
  /** 0..1 */
  confidence: number;
  reasons: SuggestionReason[];
  /** Another element scored almost as high for this role. */
  ambiguous: boolean;
};

export type SuggestionOptions = {
  locationKeywords: readonly string[];
  /** Minimum score for a suggestion to be made. */
  minScore?: number;
};

type Scored = {
  role: FieldRole;
  key: string;
  score: number;
  reasons: SuggestionReason[];
};

type Item = {
  candidate: SlotCandidate;
  el: PageElement;
  text: string;
  cls: TextClass;
  /** Font size when Canva reports it, else the element height. */
  size: number;
};

const AMBIGUITY_MARGIN = 0.1;
const DEFAULT_MIN_SCORE = 0.3;

/** Relative rank of `value` among `values`: 1 for the largest, 0 for the smallest. */
function rank(value: number, values: number[]) {
  if (values.length <= 1) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.indexOf(value) / (sorted.length - 1);
}

const isImage = (el: PageElement) =>
  el.fills?.some((f) => f.kind === "image") ?? false;

function buildItems(snapshot: PageSnapshot, detection: SlotDetection): Item[] {
  return detection.candidates.flatMap((candidate) => {
    const el = snapshot.byKey.get(candidate.elementKey);
    if (!el) return [];
    const text = el.kind === "text" ? (el.text?.plaintext ?? "") : "";
    return [
      {
        candidate,
        el,
        text,
        cls: el.kind === "text" ? classifyText(text) : "other",
        size: el.text?.fontSize ?? el.bounds.height,
      },
    ];
  });
}

/** Scores every (role, element) pair in one slot from content and formatting. */
export function scoreSlot(
  snapshot: PageSnapshot,
  detection: SlotDetection,
  options: SuggestionOptions,
): Scored[] {
  const items = buildItems(snapshot, detection);
  const scored: Scored[] = [];
  const add = (
    role: FieldRole,
    item: Item,
    score: number,
    reasons: SuggestionReason[],
  ) => {
    if (roleAccepts(role, item.el.kind)) {
      scored.push({
        role,
        key: item.el.key,
        score: Math.min(1, score),
        reasons,
      });
    }
  };

  // Product image: image-filled rectangles and shapes, larger is better.
  const images = items.filter(
    (i) => i.el.kind !== "text" && i.el.kind !== "group" && isImage(i.el),
  );
  const imageAreas = images.map((i) => area(i.candidate.relBox));
  for (const item of images) {
    const relArea = area(item.candidate.relBox);
    if (relArea < 0.04) {
      add("productImage", item, 0.25, ["image_fill"]);
    } else {
      const r = rank(relArea, imageAreas);
      add(
        "productImage",
        item,
        0.6 + 0.35 * r,
        r === 1 ? ["image_fill", "largest_image"] : ["image_fill"],
      );
    }
  }

  const texts = items.filter(
    (i) => i.el.kind === "text" && i.text.trim() !== "",
  );
  const isLocation = (i: Item) =>
    containsKeyword(i.text, options.locationKeywords);

  // Split prices: the largest number is the dollar part, a smaller number to
  // its right is the cents part.
  const numeric = texts
    .filter((i) => i.cls === "dollars" || i.cls === "cents")
    .sort((a, b) => b.size - a.size);
  const dollar = numeric[0];
  if (dollar) {
    const cents = numeric.find(
      (i) =>
        i !== dollar &&
        i.size < dollar.size &&
        center(i.el.bounds).x > center(dollar.el.bounds).x &&
        i.el.bounds.top < dollar.el.bounds.top + dollar.el.bounds.height * 0.75,
    );
    if (cents) {
      add("priceDollar", dollar, 0.9, ["split_price_large"]);
      add("priceCents", cents, 0.9, ["split_price_small"]);
    } else {
      add("priceDollar", dollar, dollar.cls === "dollars" ? 0.6 : 0.4, [
        "split_price_large",
      ]);
    }
    for (const i of numeric) {
      if (i !== dollar && i !== cents && i.cls === "cents") {
        add("priceCents", i, 0.45, ["split_price_small"]);
      }
    }
  }

  const prices = texts.filter((i) => i.cls === "price" || i.cls === "regular");
  for (const item of texts) {
    switch (item.cls) {
      case "regular":
        add("regularPrice", item, 0.9, ["regular_label"]);
        break;
      case "price":
        if (item.el.text?.strikethrough) {
          add("regularPrice", item, 0.85, ["strikethrough"]);
        } else if (dollar) {
          add("regularPrice", item, 0.6, ["secondary_price"]);
        } else {
          const r = rank(
            item.size,
            prices.map((p) => p.size),
          );
          add("priceDollar", item, 0.4 + 0.1 * r, ["combined_price"]);
          add("regularPrice", item, 0.45 - 0.1 * r, ["secondary_price"]);
        }
        break;
      case "for":
        add("forQuantity", item, 0.9, ["for_pattern"]);
        break;
      case "unit":
        add("unit", item, 0.9, ["unit_pattern"]);
        break;
      case "size":
        add("size", item, 0.85, ["size_pattern"]);
        break;
      case "promo":
        add("promoBadge", item, 0.8, ["promo_text"]);
        break;
      default:
        break;
    }
    if (isLocation(item)) {
      add("locationBadge", item, 0.85, ["location_keyword"]);
    }
  }

  // Product names: the larger the text, the more likely it's the name.
  const chinese = texts.filter((i) => i.cls === "chinese" && !isLocation(i));
  for (const item of chinese) {
    const r = rank(
      item.size * item.text.length,
      chinese.map((c) => c.size * c.text.length),
    );
    add(
      "nameZh",
      item,
      0.55 + 0.3 * r,
      r === 1 ? ["chinese_text", "largest_text"] : ["chinese_text"],
    );
  }
  const english = texts.filter((i) => i.cls === "english" && !isLocation(i));
  for (const item of english) {
    const r = rank(
      item.size,
      english.map((e) => e.size),
    );
    const bold = item.el.text?.bold ? 0.05 : 0;
    const long = item.text.length >= 6 ? 0.05 : 0;
    add(
      "nameEn",
      item,
      0.45 + 0.3 * r + bold + long,
      r === 1 ? ["english_text", "largest_text"] : ["english_text"],
    );
  }

  // Badges are often a shape with text on it, grouped together. Prefer the
  // group when it's small compared with the slot.
  for (const s of [...scored]) {
    if (s.role !== "promoBadge" && s.role !== "locationBadge") continue;
    const el = snapshot.byKey.get(s.key);
    const parent = el?.parentKey ? snapshot.byKey.get(el.parentKey) : undefined;
    const parentCandidate = parent
      ? detection.candidates.find((c) => c.elementKey === parent.key)
      : undefined;
    if (parent && parentCandidate && area(parentCandidate.relBox) < 0.4) {
      scored.push({ ...s, key: parent.key, score: s.score + 0.02 });
    }
  }

  return scored;
}

function related(snapshot: PageSnapshot, key: string): string[] {
  const el = snapshot.byKey.get(key);
  if (!el) return [key];
  const out = [key];
  let parent = el.parentKey;
  while (parent) {
    out.push(parent);
    parent = snapshot.byKey.get(parent)?.parentKey;
  }
  const stack = [...(el.childKeys ?? [])];
  while (stack.length) {
    const k = stack.pop();
    if (!k) continue;
    out.push(k);
    stack.push(...(snapshot.byKey.get(k)?.childKeys ?? []));
  }
  return out;
}

/**
 * Picks one element per role, highest score first. An element (and its
 * parent group or children) is used for at most one role.
 */
export function assignRoles(
  snapshot: PageSnapshot,
  scored: Scored[],
  minScore = DEFAULT_MIN_SCORE,
): RoleSuggestion[] {
  const best = new Map<string, Scored>();
  for (const s of scored) {
    const id = `${s.role}|${s.key}`;
    const prev = best.get(id);
    if (!prev || prev.score < s.score) best.set(id, s);
  }
  const ordered = [...best.values()]
    .filter((s) => s.score >= minScore)
    .sort((a, b) => b.score - a.score);

  const usedRoles = new Set<FieldRole>();
  const usedKeys = new Set<string>();
  const result: RoleSuggestion[] = [];
  for (const s of ordered) {
    if (usedRoles.has(s.role) || usedKeys.has(s.key)) continue;
    const runnerUp = ordered.find(
      (o) => o.role === s.role && o.key !== s.key && !usedKeys.has(o.key),
    );
    usedRoles.add(s.role);
    related(snapshot, s.key).forEach((k) => usedKeys.add(k));
    result.push({
      role: s.role,
      elementKey: s.key,
      confidence: Math.round(Math.min(1, s.score) * 100) / 100,
      reasons: s.reasons,
      ambiguous:
        runnerUp != null && s.score - runnerUp.score < AMBIGUITY_MARGIN,
    });
  }
  return result;
}

/** Suggests roles for one slot on its own. */
export function suggestRoles(
  snapshot: PageSnapshot,
  detection: SlotDetection,
  options: SuggestionOptions,
): RoleSuggestion[] {
  return assignRoles(
    snapshot,
    scoreSlot(snapshot, detection, options),
    options.minScore,
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/**
 * Suggests roles for a group of slots that share a layout (e.g. one region).
 *
 * First each slot is scored on its own. Then, for each role, the typical
 * position inside the slot is taken from confident suggestions in at least
 * two slots, and candidates near that position get a bonus. This fixes slots
 * where the text alone is ambiguous, using the layout repeated across the
 * flyer.
 */
export function suggestRolesForLayout(
  snapshot: PageSnapshot,
  detections: readonly SlotDetection[],
  options: SuggestionOptions,
): Record<string, RoleSuggestion[]> {
  const firstPass = detections.map((d) => ({
    detection: d,
    scored: scoreSlot(snapshot, d, options),
  }));
  const initial = firstPass.map(({ detection, scored }) => ({
    detection,
    scored,
    suggestions: assignRoles(snapshot, scored, options.minScore),
  }));

  const positions = new Map<FieldRole, { x: number; y: number }[]>();
  for (const { detection, suggestions } of initial) {
    for (const s of suggestions) {
      if (s.confidence < 0.6 || s.ambiguous) continue;
      const c = detection.candidates.find((x) => x.elementKey === s.elementKey);
      if (!c) continue;
      const list = positions.get(s.role) ?? [];
      list.push(center(c.relBox));
      positions.set(s.role, list);
    }
  }
  const consensus = new Map<FieldRole, { x: number; y: number }>();
  for (const [role, list] of positions) {
    if (list.length >= 2) {
      consensus.set(role, {
        x: median(list.map((p) => p.x)),
        y: median(list.map((p) => p.y)),
      });
    }
  }

  const out: Record<string, RoleSuggestion[]> = {};
  for (const { detection, scored } of initial) {
    const relBoxOf = new Map<string, Box>(
      detection.candidates.map((c) => [c.elementKey, c.relBox]),
    );
    const boosted: Scored[] = scored.map((s) => {
      const target = consensus.get(s.role);
      const rel = relBoxOf.get(s.key);
      if (!target || !rel) return s;
      const d = distance(center(rel), target);
      const bonus = 0.25 * Math.max(0, 1 - d / 0.2) - (d > 0.35 ? 0.15 : 0);
      return bonus > 0
        ? {
            ...s,
            score: s.score + bonus,
            reasons: [...s.reasons, "repeated_layout"],
          }
        : { ...s, score: s.score + bonus };
    });
    out[detection.slotId] = assignRoles(snapshot, boosted, options.minScore);
  }
  return out;
}

/** Text shown for an element in pickers: its text, or text found inside a group. */
export function elementPreviewText(snapshot: PageSnapshot, el: PageElement) {
  return textWithin(snapshot, el).replace(/\s+/g, " ").trim();
}
