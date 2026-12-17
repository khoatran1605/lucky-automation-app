import type { DesignEditing, RichtextRange, TextRegion } from "@canva/design";
import { openDesign } from "@canva/design";
import { buildSnapshot } from "src/domain/page_snapshot";
import type {
  ProductInputs,
  TextChange,
  UpdatePlan,
} from "src/domain/product_update";
import {
  planProductUpdate,
  resolveProductSlot,
  samePlan,
} from "src/domain/product_update";
import type { FlyerTemplate } from "src/domain/template";
import type { TextEdit } from "src/domain/text_edit";
import {
  finalBounds,
  orderForApply,
  planTextEdits,
  splitAtRegions,
} from "src/domain/text_edit";
import { toRawPage } from "./read_page";

export type ApplyRequest = {
  template: FlyerTemplate;
  slotId: string;
  inputs: ProductInputs;
  /** The plan the user reviewed and confirmed. */
  reviewed: UpdatePlan;
};

export type ApplyResult =
  /** Every change was written and saved with `session.sync()`. */
  | { status: "applied"; changes: TextChange[] }
  /** The page changed since the review; nothing was written. */
  | { status: "stale"; plan: UpdatePlan }
  /** Validation failed in the editing session; nothing was written. */
  | { status: "blocked"; plan: UpdatePlan }
  | { status: "unsupported_page" }
  /**
   * A write didn't come out as planned (text or formatting), so the session
   * was dropped without syncing; nothing was written.
   */
  | {
      status: "not_applied";
      role: TextChange["role"];
      reason: NotAppliedReason;
    }
  | { status: "error"; message: string };

export type NotAppliedReason =
  | "element_not_found"
  | "element_locked"
  | "text_changed"
  | "text_mismatch"
  | "formatting_changed";

type SdkElement =
  DesignEditing.AbsoluteElement | DesignEditing.GroupContentElement;

/** Finds the SDK element for a snapshot key such as "3" or "3.2". */
export function findElement(
  page: DesignEditing.AbsolutePage,
  key: string,
): SdkElement | undefined {
  const path = key.split(".").map(Number);
  let list: readonly SdkElement[] = page.elements.toArray();
  let el: SdkElement | undefined;
  for (const [depth, n] of path.entries()) {
    el = Number.isInteger(n) && n >= 1 ? list[n - 1] : undefined;
    if (!el) return undefined;
    if (depth < path.length - 1) {
      if (el.type !== "group") return undefined;
      list = el.contents.toArray();
    }
  }
  return el;
}

// ---------------------------------------------------------------------------
// Formatting checks
// ---------------------------------------------------------------------------

type Formatting = NonNullable<TextRegion["formatting"]>;

/** Character-level formatting the app checks after writing. */
const INLINE_KEYS = [
  "color",
  "fontWeight",
  "fontStyle",
  "decoration",
  "strikethrough",
  "link",
] as const;
const FONT_KEYS = ["fontRef", "fontSize"] as const;

/** Formatting of the character at `index` (or the last one before it). */
export function formattingAt(
  regions: readonly TextRegion[],
  index: number,
): Formatting {
  let pos = 0;
  let last: Formatting = {};
  for (const r of regions) {
    last = r.formatting ?? {};
    if (index < pos + r.text.length) return last;
    pos += r.text.length;
  }
  return last;
}

/** Formatting values of every region overlapping a range. */
function formattingIn(
  regions: readonly TextRegion[],
  index: number,
  length: number,
): Formatting[] {
  const out: Formatting[] = [];
  let pos = 0;
  for (const r of regions) {
    const end = pos + r.text.length;
    if (end > index && pos < index + Math.max(length, 1))
      out.push(r.formatting ?? {});
    pos = end;
  }
  return out;
}

function same(a: unknown, b: unknown): boolean {
  return typeof a === "string" && typeof b === "string"
    ? a.toLowerCase() === b.toLowerCase()
    : a === b;
}

function differs(
  expected: Formatting,
  actual: Formatting[],
  keys: readonly (keyof Formatting)[],
): (keyof Formatting)[] {
  return keys.filter(
    (k) =>
      expected[k] !== undefined && actual.some((a) => !same(a[k], expected[k])),
  );
}

/** True if every region of the text has the same value for each key. */
function uniform(
  regions: readonly TextRegion[],
  keys: readonly (keyof Formatting)[],
): boolean {
  const first = regions[0]?.formatting ?? {};
  return regions.every((r) =>
    keys.every((k) => same((r.formatting ?? {})[k], first[k])),
  );
}

/**
 * Replaces `before` with `after` in a text element by changing only the
 * characters that differ, then checks the result: the text must read back
 * exactly, and the new characters must have the formatting of the ones they
 * replaced. Inline formatting that changed is set back with `formatText`;
 * a font or size change is set back with `formatParagraph` only when the
 * whole text uses one font and size. Anything else is reported, and the
 * caller drops the session without syncing.
 */
export function writeText(
  range: RichtextRange,
  before: string,
  after: string,
): "ok" | "text_mismatch" | "formatting_changed" {
  const original = range.readTextRegions();
  const edits: TextEdit[] = splitAtRegions(
    planTextEdits(before, after),
    original.map((r) => r.text.length),
  );
  const expected = edits.map((e) => formattingAt(original, e.index));

  for (const e of orderForApply(edits)) {
    range.replaceText({ index: e.index, length: e.length }, e.text);
  }
  if (range.readPlaintext() !== after) return "text_mismatch";

  const bounds = finalBounds(edits);
  for (const [i, b] of bounds.entries()) {
    const want = expected[i] ?? {};
    if (b.length === 0) continue;
    const now = formattingIn(range.readTextRegions(), b.index, b.length);
    const inline = differs(want, now, INLINE_KEYS);
    if (inline.length > 0) {
      const fix: Partial<Formatting> = {};
      for (const k of inline) Object.assign(fix, { [k]: want[k] });
      range.formatText(b, fix);
    }
    const fonts = differs(want, now, FONT_KEYS);
    if (fonts.length > 0) {
      if (!uniform(original, fonts)) return "formatting_changed";
      const fix: Partial<Formatting> = {};
      for (const k of fonts) Object.assign(fix, { [k]: want[k] });
      range.formatParagraph({ index: 0, length: after.length }, fix);
    }
    const check = formattingIn(range.readTextRegions(), b.index, b.length);
    if (differs(want, check, [...INLINE_KEYS, ...FONT_KEYS]).length > 0)
      return "formatting_changed";
  }
  return "ok";
}

// ---------------------------------------------------------------------------
// Applying
// ---------------------------------------------------------------------------

/**
 * Runs inside an open editing session. Validates again against the page as
 * it is now, writes the reviewed changes, and syncs only if every write
 * came out exactly as planned.
 */
export async function applyInSession(
  session: DesignEditing.CurrentPageSession,
  request: ApplyRequest,
): Promise<ApplyResult> {
  const page = session.page;
  if (page.type !== "absolute") return { status: "unsupported_page" };
  const snapshot = buildSnapshot(toRawPage(page));
  if (!snapshot) return { status: "unsupported_page" };

  const resolution = resolveProductSlot(
    request.template,
    snapshot,
    request.slotId,
  );
  const plan = planProductUpdate(resolution, request.inputs);
  if (!plan.canApply) return { status: "blocked", plan };
  if (!samePlan(plan, request.reviewed)) return { status: "stale", plan };

  // Find every element and check it before writing anything.
  const targets: { change: TextChange; range: RichtextRange }[] = [];
  for (const change of plan.changes) {
    const el = findElement(page, change.elementKey);
    if (!el || el.type !== "text") {
      return {
        status: "not_applied",
        role: change.role,
        reason: "element_not_found",
      };
    }
    if (el.locked) {
      return {
        status: "not_applied",
        role: change.role,
        reason: "element_locked",
      };
    }
    if (el.text.readPlaintext() !== change.before) {
      return {
        status: "not_applied",
        role: change.role,
        reason: "text_changed",
      };
    }
    targets.push({ change, range: el.text });
  }

  for (const { change, range } of targets) {
    const outcome = writeText(range, change.before, change.after);
    // Returning without sync() discards every write made in this session.
    if (outcome !== "ok") {
      return { status: "not_applied", role: change.role, reason: outcome };
    }
  }

  await session.sync();
  return { status: "applied", changes: plan.changes };
}

/**
 * Applies a reviewed single-product update to the current page. This is the
 * only code in the app that calls `session.sync()`.
 */
export async function applyProductUpdate(
  request: ApplyRequest,
): Promise<ApplyResult> {
  let result: ApplyResult | undefined;
  try {
    await openDesign({ type: "current_page" }, async (session) => {
      result = await applyInSession(session, request);
    });
  } catch (e) {
    return {
      status: "error",
      message: e instanceof Error ? e.message : String(e),
    };
  }
  return (
    result ?? { status: "error", message: "The design could not be opened." }
  );
}
