import type { PageDetection, SlotCandidate } from "./detection";
import { detectSlotElements } from "./detection";
import type { ElementFingerprint } from "./fingerprint";
import { fingerprintOf, MATCH_ACCEPT, matchFingerprint } from "./fingerprint";
import { toRelative } from "./geometry";
import type { Region, Slot } from "./grid";
import { computeSlots, moveRegion } from "./grid";
import type { MapperState, SlotAssignments } from "./mapper_state";
import type { PageSnapshot } from "./page_snapshot";
import { countByKind } from "./page_snapshot";
import type { FieldRole } from "./roles";
import type { FlyerTemplate, PageTemplate, SavedSlot } from "./template";
import { newId, TEMPLATE_SCHEMA_VERSION } from "./template";

/** A slot candidate for an element, even if it isn't inside the slot any more. */
function candidateFor(
  snapshot: PageSnapshot,
  detection: PageDetection,
  slot: Slot,
  elementKey: string,
): SlotCandidate | undefined {
  const found = detection.slots[slot.id]?.candidates.find(
    (c) => c.elementKey === elementKey,
  );
  if (found) return found;
  const el = snapshot.byKey.get(elementKey);
  return el
    ? {
        elementKey,
        coverage: 0,
        relBox: toRelative(el.bounds, slot.box),
        flags: [],
      }
    : undefined;
}

/** Converts the working state into a saved page template (fingerprints, no keys). */
export function toPageTemplate(
  state: MapperState,
  snapshot: PageSnapshot,
): PageTemplate {
  const slots = computeSlots(state.regions);
  const detection = detectSlotElements(snapshot, slots);
  const saved: Record<string, SavedSlot> = {};

  for (const slot of slots) {
    const fields = state.assignments[slot.id];
    if (!fields) continue;
    const out: SavedSlot["fields"] = {};
    for (const [role, f] of Object.entries(fields)) {
      if (!f) continue;
      const el = snapshot.byKey.get(f.elementKey);
      const candidate = candidateFor(snapshot, detection, slot, f.elementKey);
      if (!el || !candidate) continue;
      out[role as FieldRole] = {
        fingerprint: fingerprintOf(el, candidate),
        status: f.status === "confirmed" ? "confirmed" : "suggested",
      };
    }
    if (Object.keys(out).length > 0) saved[slot.id] = { fields: out };
  }

  return {
    pageIdHint: snapshot.pageId,
    dimensions: snapshot.dimensions,
    elementCount: snapshot.elements.length,
    countsByKind: countByKind(snapshot.elements),
    regions: state.regions,
    slots: saved,
  };
}

export function createTemplate(
  input: { name: string; store: string; variant: string; notes?: string },
  state: MapperState,
  snapshot: PageSnapshot,
  now = new Date(),
): FlyerTemplate {
  const iso = now.toISOString();
  return {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    id: newId("tpl"),
    ...input,
    createdAt: iso,
    updatedAt: iso,
    settings: { locationKeywords: state.locationKeywords },
    pages: [toPageTemplate(state, snapshot)],
  };
}

// ---------------------------------------------------------------------------
// Restoring and validating
// ---------------------------------------------------------------------------

export type ValidationIssue =
  | {
      type: "page_resized";
      expected: { width: number; height: number };
      actual: { width: number; height: number };
      /** Same proportions: regions were scaled to fit. */
      scaled: boolean;
    }
  | { type: "content_changed"; expectedCount: number; actualCount: number }
  | { type: "field_missing"; slotId: string; role: FieldRole; sample?: string }
  | { type: "field_weak"; slotId: string; role: FieldRole; score: number }
  | { type: "slot_removed"; slotId: string };

export type ValidationReport = {
  status: "valid" | "needs_review" | "invalid";
  issues: ValidationIssue[];
  /** Fields found with a strong match. */
  matched: number;
  /** Fields in the template. */
  total: number;
};

/** Element count change (as a share) that counts as a template change. */
const CONTENT_CHANGE_RATIO = 0.1;

function scaleRegions(regions: Region[], sx: number, sy: number): Region[] {
  return regions.map((r) =>
    moveRegion(r, {
      left: r.box.left * sx,
      top: r.box.top * sy,
      width: r.box.width * sx,
      height: r.box.height * sy,
    }),
  );
}

/**
 * Restores a saved page mapping onto the current page and reports what
 * doesn't match. Every field is re-found by fingerprint; nothing relies on
 * element indexes.
 */
export function restorePageTemplate(
  page: PageTemplate,
  snapshot: PageSnapshot,
  locationKeywords: string[],
): { state: MapperState; report: ValidationReport } {
  const issues: ValidationIssue[] = [];
  let regions = page.regions;

  const expected = page.dimensions;
  const actual = snapshot.dimensions;
  if (
    expected &&
    actual &&
    (expected.width !== actual.width || expected.height !== actual.height)
  ) {
    const sx = actual.width / expected.width;
    const sy = actual.height / expected.height;
    const scaled = Math.abs(sx - sy) / Math.max(sx, sy) < 0.01;
    if (scaled) regions = scaleRegions(regions, sx, sy);
    issues.push({ type: "page_resized", expected, actual, scaled });
  }

  const actualCount = snapshot.elements.length;
  if (
    page.elementCount > 0 &&
    Math.abs(actualCount - page.elementCount) / page.elementCount >
      CONTENT_CHANGE_RATIO
  ) {
    issues.push({
      type: "content_changed",
      expectedCount: page.elementCount,
      actualCount,
    });
  }

  const slots = computeSlots(regions);
  const slotIds = new Set(slots.map((s) => s.id));
  const detection = detectSlotElements(snapshot, slots);
  const assignments: Record<string, SlotAssignments> = {};
  let matched = 0;
  let total = 0;

  for (const [slotId, saved] of Object.entries(page.slots)) {
    const entries = Object.entries(saved.fields);
    total += entries.length;
    if (!slotIds.has(slotId)) {
      issues.push({ type: "slot_removed", slotId });
      continue;
    }
    const candidates = detection.slots[slotId]?.candidates ?? [];
    const used = new Set<string>();
    const fields: SlotAssignments = {};
    // Match the most specific fingerprints first (smaller elements).
    entries.sort(
      ([, a], [, b]) =>
        (a?.fingerprint.relBox.width ?? 0) *
          (a?.fingerprint.relBox.height ?? 0) -
        (b?.fingerprint.relBox.width ?? 0) *
          (b?.fingerprint.relBox.height ?? 0),
    );
    for (const [roleKey, field] of entries) {
      if (!field) continue;
      const role = roleKey as FieldRole;
      const match = matchFingerprint(
        field.fingerprint,
        snapshot,
        candidates,
        used,
      );
      if (!match) {
        issues.push({
          type: "field_missing",
          slotId,
          role,
          sample: field.fingerprint.textSample,
        });
        continue;
      }
      used.add(match.elementKey);
      const strong = match.score >= MATCH_ACCEPT;
      if (strong) {
        matched++;
      } else {
        issues.push({ type: "field_weak", slotId, role, score: match.score });
      }
      fields[role] = {
        elementKey: match.elementKey,
        status: strong ? field.status : "review",
        confidence: match.score,
      };
    }
    assignments[slotId] = fields;
  }

  const missing = issues.filter(
    (i) => i.type === "field_missing" || i.type === "slot_removed",
  ).length;
  const badResize = issues.some((i) => i.type === "page_resized" && !i.scaled);
  const status: ValidationReport["status"] =
    badResize || (total > 0 && missing / total > 0.5)
      ? "invalid"
      : issues.length > 0
        ? "needs_review"
        : "valid";

  const counter = regions.reduce((n, r) => {
    const m = /^r(\d+)$/.exec(r.id);
    return m?.[1] ? Math.max(n, Number(m[1])) : n;
  }, regions.length);

  return {
    state: { regions, assignments, locationKeywords, regionCounter: counter },
    report: { status, issues, matched, total },
  };
}

/**
 * Copies one slot's mapping to other slots with the same layout, by finding
 * the element in each target slot that sits in the same relative place.
 * Results are suggestions; weak matches are marked for review.
 */
export function copySlotLayout(
  sourceSlotId: string,
  targetSlotIds: readonly string[],
  state: MapperState,
  snapshot: PageSnapshot,
  detection: PageDetection,
): Record<string, SlotAssignments> {
  const slots = computeSlots(state.regions);
  const source = slots.find((s) => s.id === sourceSlotId);
  const sourceFields = state.assignments[sourceSlotId];
  if (!source || !sourceFields) return {};

  const prints: [FieldRole, ElementFingerprint][] = [];
  for (const [role, f] of Object.entries(sourceFields)) {
    if (!f) continue;
    const el = snapshot.byKey.get(f.elementKey);
    const c = candidateFor(snapshot, detection, source, f.elementKey);
    if (el && c) prints.push([role as FieldRole, fingerprintOf(el, c)]);
  }

  const out: Record<string, SlotAssignments> = {};
  for (const targetId of targetSlotIds) {
    if (targetId === sourceSlotId) continue;
    const candidates = detection.slots[targetId]?.candidates ?? [];
    const existing = state.assignments[targetId] ?? {};
    const used = new Set(
      Object.values(existing)
        .filter((f) => f?.status === "confirmed")
        .map((f) => f?.elementKey ?? ""),
    );
    const fields: SlotAssignments = {};
    for (const [role, f] of Object.entries(existing)) {
      if (f?.status === "confirmed") fields[role as FieldRole] = f;
    }
    for (const [role, fp] of prints) {
      if (fields[role]) continue;
      const match = matchFingerprint(fp, snapshot, candidates, used);
      if (!match) continue;
      used.add(match.elementKey);
      fields[role] = {
        elementKey: match.elementKey,
        status: match.score >= MATCH_ACCEPT ? "suggested" : "review",
        confidence: match.score,
        reasons: ["repeated_layout"],
      };
    }
    out[targetId] = fields;
  }
  return out;
}
