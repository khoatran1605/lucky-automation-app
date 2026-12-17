import type { Box } from "./geometry";
import { area, intersectionArea, iou, toRelative } from "./geometry";
import type { Slot } from "./grid";
import type { PageElement, PageSnapshot } from "./page_snapshot";

export type DetectionOptions = {
  /** Share of an element's area that must lie in a slot to belong to it. */
  insideThreshold: number;
  /** Below this share an element is treated as outside the slot. */
  partialThreshold: number;
  /** Elements larger than this multiple of the slot area are shared backgrounds. */
  sharedAreaRatio: number;
  /** Same-type elements overlapping more than this (IoU) are flagged. */
  overlapIou: number;
};

export const DEFAULT_DETECTION_OPTIONS: DetectionOptions = {
  insideThreshold: 0.7,
  partialThreshold: 0.25,
  sharedAreaRatio: 1.5,
  overlapIou: 0.5,
};

/** Reasons an element in a slot needs a person to look at it. */
export type ReviewFlag =
  /** Only partly inside the slot. */
  | "partially_inside"
  /** Also overlaps a neighbouring slot significantly. */
  | "straddles_slots"
  /** Sits on top of another element of the same type. */
  | "overlaps_similar"
  /** Inside a group whose geometry couldn't be resolved exactly. */
  | "geometry_uncertain";

/** Why an element touching a slot was left out of it. */
export type ExclusionReason =
  /** Much larger than the slot: a background, panel or decoration. */
  | "shared_background"
  /** A group that spans more than one slot; its children are checked one by one. */
  | "spanning_group"
  /** Mostly outside the slot. */
  | "mostly_outside";

export type SlotCandidate = {
  elementKey: string;
  /** Share of the element's area inside the slot, 0..1. */
  coverage: number;
  /** Element bounds relative to the slot box (0..1 inside it). */
  relBox: Box;
  flags: ReviewFlag[];
};

export type SlotDetection = {
  slotId: string;
  candidates: SlotCandidate[];
  excluded: { elementKey: string; reason: ExclusionReason }[];
};

export type PageDetection = {
  slots: Record<string, SlotDetection>;
  /** Elements that belong to no slot (headers, footers, decorations, ...). */
  outsideKeys: string[];
  /** Elements excluded as shared backgrounds for at least one slot. */
  sharedKeys: string[];
};

/** Lines and very thin elements still need an area to compare with. */
function effectiveArea(box: Box) {
  return Math.max(area(box), Math.max(box.width, 1) * Math.max(box.height, 1));
}

function coverage(el: PageElement, slot: Slot) {
  const b = el.bounds;
  const padded: Box = {
    left: b.left,
    top: b.top,
    width: Math.max(b.width, 1),
    height: Math.max(b.height, 1),
  };
  return intersectionArea(padded, slot.box) / effectiveArea(b);
}

/**
 * Assigns page elements to slots by bounding box.
 *
 * - An element belongs to the slot holding most of its area, if that share is
 *   at least `insideThreshold`; between `partialThreshold` and that it is
 *   still assigned, but flagged for review.
 * - Elements much larger than a slot (backgrounds, panels, shared
 *   decorations) are excluded from it.
 * - Groups that span several slots are excluded, but their children are
 *   assessed individually, so a row of products grouped together still works.
 * - Elements outside every slot (headers, footers, logos) are ignored.
 */
export function detectSlotElements(
  snapshot: PageSnapshot,
  slots: readonly Slot[],
  options: DetectionOptions = DEFAULT_DETECTION_OPTIONS,
): PageDetection {
  const active = slots.filter((s) => !s.disabled);
  const result: PageDetection = { slots: {}, outsideKeys: [], sharedKeys: [] };
  for (const slot of active) {
    result.slots[slot.id] = { slotId: slot.id, candidates: [], excluded: [] };
  }
  const shared = new Set<string>();

  for (const el of snapshot.elements) {
    const overlaps = active
      .map((slot) => ({ slot, share: coverage(el, slot) }))
      .filter((o) => o.share > 0)
      .sort((a, b) => b.share - a.share);

    if (overlaps.length === 0) {
      result.outsideKeys.push(el.key);
      continue;
    }

    const elArea = effectiveArea(el.bounds);
    const best = overlaps[0];
    const second = overlaps[1];

    // Backgrounds and decorations bigger than the slots they cover.
    if (best && elArea > area(best.slot.box) * options.sharedAreaRatio) {
      for (const o of overlaps) {
        result.slots[o.slot.id]?.excluded.push({
          elementKey: el.key,
          reason: el.kind === "group" ? "spanning_group" : "shared_background",
        });
      }
      shared.add(el.key);
      continue;
    }

    if (!best || best.share < options.partialThreshold) {
      for (const o of overlaps) {
        result.slots[o.slot.id]?.excluded.push({
          elementKey: el.key,
          reason: "mostly_outside",
        });
      }
      result.outsideKeys.push(el.key);
      continue;
    }

    const straddles =
      second != null && second.share >= options.partialThreshold;
    if (el.kind === "group" && straddles) {
      for (const o of overlaps) {
        result.slots[o.slot.id]?.excluded.push({
          elementKey: el.key,
          reason: "spanning_group",
        });
      }
      continue;
    }

    const flags: ReviewFlag[] = [];
    if (best.share < options.insideThreshold) flags.push("partially_inside");
    if (straddles) flags.push("straddles_slots");
    if (el.geometry === "group_inconsistent") flags.push("geometry_uncertain");

    result.slots[best.slot.id]?.candidates.push({
      elementKey: el.key,
      coverage: best.share,
      relBox: toRelative(el.bounds, best.slot.box),
      flags,
    });
  }

  // Stacked duplicates of the same kind (e.g. two prices on top of each other).
  for (const detection of Object.values(result.slots)) {
    const leaves = detection.candidates.filter((c) => {
      const el = snapshot.byKey.get(c.elementKey);
      return el != null && el.kind !== "group";
    });
    for (let i = 0; i < leaves.length; i++) {
      for (let j = i + 1; j < leaves.length; j++) {
        const a = leaves[i];
        const b = leaves[j];
        const elA = a && snapshot.byKey.get(a.elementKey);
        const elB = b && snapshot.byKey.get(b.elementKey);
        if (!a || !b || !elA || !elB || elA.kind !== elB.kind) continue;
        if (iou(elA.bounds, elB.bounds) > options.overlapIou) {
          if (!a.flags.includes("overlaps_similar"))
            a.flags.push("overlaps_similar");
          if (!b.flags.includes("overlaps_similar"))
            b.flags.push("overlaps_similar");
        }
      }
    }
  }

  result.sharedKeys = [...shared];
  return result;
}

/** Candidates that need review, across all slots. */
export function countFlagged(detection: PageDetection) {
  return Object.values(detection.slots).reduce(
    (n, s) => n + s.candidates.filter((c) => c.flags.length > 0).length,
    0,
  );
}
