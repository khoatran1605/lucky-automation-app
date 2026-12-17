/**
 * Single product update: finds a template's mapped elements for one slot on
 * the current page, checks they are safe to write, and turns the values the
 * user typed into exact text changes (before → after) for those elements.
 *
 * Pure: no SDK access. The Canva layer (src/canva/apply_product_update.ts)
 * runs the same resolution again inside the editing session and refuses to
 * write unless it produces exactly the changes the user reviewed.
 */

import { detectSlotElements } from "./detection";
import type { ReviewFlag } from "./detection";
import { MATCH_ACCEPT, similarity } from "./fingerprint";
import { computeSlots } from "./grid";
import type { PageSnapshot } from "./page_snapshot";
import {
  hasDecimalPrice,
  parsePriceInput,
  parseQuantityInput,
  readCents,
  readDollars,
  readPriceFromText,
  readQuantity,
  rewriteCentsText,
  rewriteDollarsText,
  rewritePriceText,
  rewriteQuantityText,
} from "./price_format";
import type { PriceInputError } from "./price_format";
import type { FieldRole } from "./roles";
import type { FlyerTemplate } from "./template";
import type { ValidationReport } from "./template_mapping";
import { restorePageTemplate } from "./template_mapping";

/** The values the product editor lets the user change. */
export const EDITABLE_FIELDS = [
  "nameEn",
  "nameZh",
  "size",
  "price",
  "regularPrice",
  "forQuantity",
  "unit",
] as const;

export type EditableField = (typeof EDITABLE_FIELDS)[number];

/** Mapped roles each editable value is written to. */
export const ROLES_FOR_FIELD: Record<EditableField, readonly FieldRole[]> = {
  nameEn: ["nameEn"],
  nameZh: ["nameZh"],
  size: ["size"],
  price: ["priceDollar", "priceCents"],
  regularPrice: ["regularPrice"],
  forQuantity: ["forQuantity"],
  unit: ["unit"],
};

export const UPDATE_ROLES: readonly FieldRole[] = EDITABLE_FIELDS.flatMap(
  (f) => ROLES_FOR_FIELD[f],
);

/** Longest text accepted for a name, size or unit. */
export const MAX_TEXT_LENGTH = 200;

/** Score gap under which a second element counts as an equally good match. */
const AMBIGUITY_MARGIN = 0.05;

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

export type TargetProblem =
  /** The template doesn't map this field in this slot. */
  | "not_mapped"
  /** Mapped, but only as a suggestion: confirm it in the Grid Mapper. */
  | "not_confirmed"
  /** No element on the page matches the saved fingerprint. */
  | "missing"
  /** Only a weak match was found. */
  | "weak_match"
  /** Two or more elements match equally well, or elements are stacked. */
  | "ambiguous"
  /** The element (or a group it is in) is locked. */
  | "locked"
  /** The element isn't a text element (e.g. a group or unsupported). */
  | "not_text"
  /** The element has no text to keep the formatting of. */
  | "empty_text"
  /** The same element is mapped to two fields. */
  | "shared";

export type TargetWarning = Extract<
  ReviewFlag,
  "partially_inside" | "straddles_slots" | "geometry_uncertain"
>;

export type RoleTarget =
  | {
      state: "ok";
      role: FieldRole;
      elementKey: string;
      text: string;
      score: number;
      warnings: TargetWarning[];
    }
  | {
      state: "problem";
      role: FieldRole;
      problem: TargetProblem;
      elementKey?: string;
      text?: string;
      score?: number;
    };

export type PageProblem =
  /** The template has no page mapping. */
  | "no_page_template"
  /** The current page is locked. */
  | "page_locked"
  /** The template doesn't fit this page (see the report). */
  | "template_invalid"
  /** The slot isn't in the template, or is skipped. */
  | "slot_not_found";

export type SlotResolution = {
  slotId: string;
  slotNumber?: number;
  pageProblems: PageProblem[];
  /** Validation of the whole template against the page. */
  report: ValidationReport;
  /** The page isn't the one the template was saved on (e.g. a copy). */
  pageIdChanged: boolean;
  targets: Partial<Record<FieldRole, RoleTarget>>;
};

const EMPTY_REPORT: ValidationReport = {
  status: "invalid",
  issues: [],
  matched: 0,
  total: 0,
};

function isLocked(snapshot: PageSnapshot, key: string): boolean {
  for (let k: string | undefined = key; k != null;) {
    const el = snapshot.byKey.get(k);
    if (!el) return false;
    if (el.locked) return true;
    k = el.parentKey;
  }
  return false;
}

/** Template slots that map at least one field the editor can change. */
export function updatableSlots(
  template: FlyerTemplate,
): { slotId: string; number?: number; sample?: string }[] {
  const page = template.pages[0];
  if (!page) return [];
  return computeSlots(page.regions)
    .filter((s) => !s.disabled)
    .flatMap((s) => {
      const fields = page.slots[s.id]?.fields;
      if (!fields || !UPDATE_ROLES.some((r) => fields[r])) return [];
      const sample =
        fields.nameEn?.fingerprint.textSample ??
        fields.nameZh?.fingerprint.textSample;
      return [{ slotId: s.id, number: s.number, sample }];
    });
}

/**
 * Finds the elements mapped to one slot of a template on the current page
 * and checks each of them can be written safely.
 */
export function resolveProductSlot(
  template: FlyerTemplate,
  snapshot: PageSnapshot,
  slotId: string,
): SlotResolution {
  const pageTemplate = template.pages[0];
  if (!pageTemplate) {
    return {
      slotId,
      pageProblems: ["no_page_template"],
      report: EMPTY_REPORT,
      pageIdChanged: false,
      targets: {},
    };
  }

  const { state, report } = restorePageTemplate(
    pageTemplate,
    snapshot,
    template.settings.locationKeywords,
  );
  const pageProblems: PageProblem[] = [];
  if (snapshot.locked) pageProblems.push("page_locked");
  if (report.status === "invalid") pageProblems.push("template_invalid");

  const slots = computeSlots(state.regions);
  const slot = slots.find((s) => s.id === slotId && !s.disabled);
  const saved = pageTemplate.slots[slotId];
  if (!slot || !saved) pageProblems.push("slot_not_found");

  const pageIdChanged =
    pageTemplate.pageIdHint != null &&
    snapshot.pageId != null &&
    pageTemplate.pageIdHint !== snapshot.pageId;

  const targets: Partial<Record<FieldRole, RoleTarget>> = {};
  if (!slot || !saved) {
    return { slotId, pageProblems, report, pageIdChanged, targets };
  }

  const detection = detectSlotElements(snapshot, slots).slots[slotId];
  const candidates = detection?.candidates ?? [];
  const assigned = state.assignments[slotId] ?? {};
  const assignedKeys = new Set(
    Object.values(assigned).map((a) => a?.elementKey),
  );

  for (const role of UPDATE_ROLES) {
    const field = saved.fields[role];
    if (!field) {
      targets[role] = { state: "problem", role, problem: "not_mapped" };
      continue;
    }
    const a = assigned[role];
    const el = a ? snapshot.byKey.get(a.elementKey) : undefined;
    if (!a || !el) {
      targets[role] = { state: "problem", role, problem: "missing" };
      continue;
    }
    const base = {
      role,
      elementKey: a.elementKey,
      text: el.text?.plaintext,
      score: a.confidence,
    };
    const problem = (p: TargetProblem): RoleTarget => ({
      state: "problem",
      ...base,
      problem: p,
    });

    if (field.status !== "confirmed") {
      targets[role] = problem("not_confirmed");
      continue;
    }
    if (a.status === "review") {
      targets[role] = problem("weak_match");
      continue;
    }
    if (el.kind !== "text" || !el.text) {
      targets[role] = problem("not_text");
      continue;
    }
    if (isLocked(snapshot, el.key)) {
      targets[role] = problem("locked");
      continue;
    }
    if (el.text.plaintext.trim() === "") {
      targets[role] = problem("empty_text");
      continue;
    }

    const candidate = candidates.find((c) => c.elementKey === el.key);
    const score = a.confidence ?? 0;
    const rival = candidates.some((c) => {
      if (c.elementKey === el.key || assignedKeys.has(c.elementKey))
        return false;
      const other = snapshot.byKey.get(c.elementKey);
      if (!other) return false;
      const s = similarity(field.fingerprint, other, c);
      return s >= MATCH_ACCEPT && s >= score - AMBIGUITY_MARGIN;
    });
    if (rival || candidate?.flags.includes("overlaps_similar")) {
      targets[role] = problem("ambiguous");
      continue;
    }

    const warnings = (candidate?.flags ?? []).filter(
      (f): f is TargetWarning =>
        f === "partially_inside" ||
        f === "straddles_slots" ||
        f === "geometry_uncertain",
    );
    targets[role] = {
      state: "ok",
      role,
      elementKey: el.key,
      text: el.text.plaintext,
      score,
      warnings,
    };
  }

  // One element written by two fields would get two different values.
  const counts = new Map<string, number>();
  for (const t of Object.values(targets)) {
    if (t?.state === "ok")
      counts.set(t.elementKey, (counts.get(t.elementKey) ?? 0) + 1);
  }
  for (const [role, t] of Object.entries(targets)) {
    if (t?.state === "ok" && (counts.get(t.elementKey) ?? 0) > 1) {
      targets[role as FieldRole] = {
        state: "problem",
        role: t.role,
        problem: "shared",
        elementKey: t.elementKey,
        text: t.text,
        score: t.score,
      };
    }
  }

  return {
    slotId,
    slotNumber: slot.number,
    pageProblems,
    report,
    pageIdChanged,
    targets,
  };
}

// ---------------------------------------------------------------------------
// Field availability and current values
// ---------------------------------------------------------------------------

export type FieldAvailability =
  | { state: "editable"; current: string }
  | { state: "not_mapped" }
  | {
      state: "blocked";
      reason:
        | { type: "page" }
        | { type: "target"; role: FieldRole; problem: TargetProblem }
        /** The mapped text has no number where one is needed. */
        | { type: "unreadable"; role: FieldRole }
        /** Cents are mapped but dollars aren't. */
        | { type: "dollars_not_mapped" };
    };

function ok(
  res: SlotResolution,
  role: FieldRole,
): Extract<RoleTarget, { state: "ok" }> | undefined {
  const t = res.targets[role];
  return t?.state === "ok" ? t : undefined;
}

function problemOf(res: SlotResolution, role: FieldRole) {
  const t = res.targets[role];
  return t?.state === "problem" ? t.problem : undefined;
}

/** Whether a field can be edited, and its current value if so. */
export function fieldAvailability(
  res: SlotResolution,
  field: EditableField,
): FieldAvailability {
  const mapped = ROLES_FOR_FIELD[field].some((r) => {
    const t = res.targets[r];
    return t != null && !(t.state === "problem" && t.problem === "not_mapped");
  });
  if (!mapped) return { state: "not_mapped" };
  if (res.pageProblems.length > 0)
    return { state: "blocked", reason: { type: "page" } };

  const blockedBy = (role: FieldRole): FieldAvailability | undefined => {
    const p = problemOf(res, role);
    return p && p !== "not_mapped"
      ? { state: "blocked", reason: { type: "target", role, problem: p } }
      : undefined;
  };
  const unreadable = (role: FieldRole): FieldAvailability => ({
    state: "blocked",
    reason: { type: "unreadable", role },
  });

  switch (field) {
    case "price": {
      const dollars = ok(res, "priceDollar");
      const blocked = blockedBy("priceDollar");
      if (blocked) return blocked;
      if (!dollars) {
        return { state: "blocked", reason: { type: "dollars_not_mapped" } };
      }
      if (hasDecimalPrice(dollars.text)) {
        const cents = readPriceFromText(dollars.text);
        return cents == null
          ? unreadable("priceDollar")
          : { state: "editable", current: formatCurrent(cents) };
      }
      const d = readDollars(dollars.text);
      if (d == null) return unreadable("priceDollar");
      const centsBlocked = blockedBy("priceCents");
      if (centsBlocked) return centsBlocked;
      const centsTarget = ok(res, "priceCents");
      const c = centsTarget ? readCents(centsTarget.text) : 0;
      if (c == null) return unreadable("priceCents");
      return { state: "editable", current: formatCurrent(d * 100 + c) };
    }
    case "regularPrice": {
      const blocked = blockedBy("regularPrice");
      if (blocked) return blocked;
      const t = ok(res, "regularPrice");
      if (!t) return { state: "not_mapped" };
      const cents = readPriceFromText(t.text);
      return cents == null
        ? unreadable("regularPrice")
        : { state: "editable", current: formatCurrent(cents) };
    }
    case "forQuantity": {
      const blocked = blockedBy("forQuantity");
      if (blocked) return blocked;
      const t = ok(res, "forQuantity");
      if (!t) return { state: "not_mapped" };
      const q = readQuantity(t.text);
      return q == null
        ? unreadable("forQuantity")
        : { state: "editable", current: String(q) };
    }
    default: {
      const role = ROLES_FOR_FIELD[field][0] as FieldRole;
      const blocked = blockedBy(role);
      if (blocked) return blocked;
      const t = ok(res, role);
      return t
        ? { state: "editable", current: t.text }
        : { state: "not_mapped" };
    }
  }
}

function formatCurrent(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/** Current values of every editable field, as the editor shows them. */
export function currentValues(
  res: SlotResolution,
): Partial<Record<EditableField, string>> {
  const out: Partial<Record<EditableField, string>> = {};
  for (const f of EDITABLE_FIELDS) {
    const a = fieldAvailability(res, f);
    if (a.state === "editable") out[f] = a.current;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

export type TextChange = {
  field: EditableField;
  role: FieldRole;
  elementKey: string;
  before: string;
  after: string;
};

export type FieldError =
  | "blocked"
  | "empty"
  | "too_long"
  | PriceInputError
  | "invalid_quantity"
  /** The price has cents but the template maps no cents element. */
  | "cents_not_mapped"
  /** The mapped text holds no number to replace. */
  | "no_number";

export type UpdatePlan = {
  slotId: string;
  changes: TextChange[];
  errors: Partial<Record<EditableField, FieldError>>;
  /** True when there is something to write and nothing blocks it. */
  canApply: boolean;
};

export type ProductInputs = Partial<Record<EditableField, string>>;

/**
 * Turns the editor's values into text changes. Fields left at their current
 * value produce no change; fields that can't be written produce an error.
 */
export function planProductUpdate(
  res: SlotResolution,
  inputs: ProductInputs,
): UpdatePlan {
  const changes: TextChange[] = [];
  const errors: Partial<Record<EditableField, FieldError>> = {};

  const change = (
    field: EditableField,
    role: FieldRole,
    after: string | undefined,
  ): boolean => {
    const t = ok(res, role);
    if (!t) return false;
    if (after == null) {
      errors[field] = "no_number";
      return false;
    }
    if (after !== t.text) {
      changes.push({
        field,
        role,
        elementKey: t.elementKey,
        before: t.text,
        after,
      });
    }
    return true;
  };

  for (const field of EDITABLE_FIELDS) {
    const input = inputs[field];
    if (input == null) continue;
    const availability = fieldAvailability(res, field);
    const current =
      availability.state === "editable" ? availability.current : undefined;

    switch (field) {
      case "price":
      case "regularPrice": {
        const parsed = parsePriceInput(input);
        if (current != null && parsed.ok) {
          const was = parsePriceInput(current);
          if (was.ok && was.value === parsed.value) continue;
        }
        if (availability.state !== "editable") {
          if (input.trim() !== "") errors[field] = "blocked";
          continue;
        }
        if (!parsed.ok) {
          errors[field] = parsed.error;
          continue;
        }
        const cents = parsed.value;
        if (field === "regularPrice") {
          const t = ok(res, "regularPrice");
          change(field, "regularPrice", t && rewritePriceText(t.text, cents));
          continue;
        }
        const dollars = ok(res, "priceDollar");
        if (!dollars) continue;
        if (hasDecimalPrice(dollars.text)) {
          change(field, "priceDollar", rewritePriceText(dollars.text, cents));
          continue;
        }
        const centsTarget = ok(res, "priceCents");
        if (!centsTarget && cents % 100 !== 0) {
          errors[field] = "cents_not_mapped";
          continue;
        }
        change(field, "priceDollar", rewriteDollarsText(dollars.text, cents));
        if (centsTarget) {
          change(
            field,
            "priceCents",
            rewriteCentsText(centsTarget.text, cents),
          );
        }
        continue;
      }
      case "forQuantity": {
        if (input.trim() === current) continue;
        if (availability.state !== "editable") {
          if (input.trim() !== "") errors[field] = "blocked";
          continue;
        }
        const parsed = parseQuantityInput(input);
        if (!parsed.ok) {
          errors[field] =
            parsed.error === "empty" ? "empty" : "invalid_quantity";
          continue;
        }
        const t = ok(res, "forQuantity");
        change(
          field,
          "forQuantity",
          t && rewriteQuantityText(t.text, parsed.value),
        );
        continue;
      }
      default: {
        if (input === current) continue;
        if (availability.state !== "editable") {
          if (input.trim() !== "") errors[field] = "blocked";
          continue;
        }
        if (input.trim() === "") {
          errors[field] = "empty";
          continue;
        }
        if (input.length > MAX_TEXT_LENGTH) {
          errors[field] = "too_long";
          continue;
        }
        change(field, ROLES_FOR_FIELD[field][0] as FieldRole, input);
      }
    }
  }

  return {
    slotId: res.slotId,
    changes,
    errors,
    canApply:
      changes.length > 0 &&
      Object.keys(errors).length === 0 &&
      res.pageProblems.length === 0,
  };
}

/**
 * True if two plans write the same text to the same fields. Element keys
 * are not compared: they come from layer order, which may differ between
 * sessions even when the elements are the same.
 */
export function samePlan(a: UpdatePlan, b: UpdatePlan): boolean {
  if (a.slotId !== b.slotId || a.changes.length !== b.changes.length)
    return false;
  const key = (c: TextChange) =>
    JSON.stringify([c.field, c.role, c.before, c.after]);
  const left = a.changes.map(key).sort();
  const right = b.changes.map(key).sort();
  return left.every((k, i) => k === right[i]);
}
