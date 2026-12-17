import type { ElementFingerprint } from "./fingerprint";
import type { Box } from "./geometry";
import type { Region, SlotOverride } from "./grid";
import type { ElementKind } from "./page_snapshot";
import type { FieldRole } from "./roles";
import { isFieldRole } from "./roles";
import type { TextClass } from "./text_patterns";

export const TEMPLATE_SCHEMA_VERSION = 1;
export const EXPORT_FORMAT = "lucky-flyer-templates";

export type SavedField = {
  fingerprint: ElementFingerprint;
  status: "confirmed" | "suggested";
};

export type SavedSlot = {
  fields: Partial<Record<FieldRole, SavedField>>;
};

/** Mapping for one page of a flyer. */
export type PageTemplate = {
  /** Page id when saved. Only a hint: copied designs get new ids. */
  pageIdHint?: string;
  dimensions?: { width: number; height: number };
  /** Element totals when saved, used to notice template changes. */
  elementCount: number;
  countsByKind: Partial<Record<ElementKind, number>>;
  regions: Region[];
  /** Keyed by slot id (`regionId:row-column`). */
  slots: Record<string, SavedSlot>;
};

export type FlyerTemplate = {
  schemaVersion: typeof TEMPLATE_SCHEMA_VERSION;
  id: string;
  name: string;
  /** Store or location, e.g. "Calgary". */
  store: string;
  /** Seasonal or layout variant, e.g. "Christmas" or "Weekly A". */
  variant: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  settings: { locationKeywords: string[] };
  /** One entry per mapped page. Phase 2 maps the current page only. */
  pages: PageTemplate[];
};

export type TemplateExport = {
  format: typeof EXPORT_FORMAT;
  schemaVersion: typeof TEMPLATE_SCHEMA_VERSION;
  exportedAt: string;
  templates: FlyerTemplate[];
};

export function newId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

export function exportTemplates(
  templates: readonly FlyerTemplate[],
  now = new Date(),
): string {
  const payload: TemplateExport = {
    format: EXPORT_FORMAT,
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    templates: [...templates],
  };
  return JSON.stringify(payload, null, 2);
}

// ---------------------------------------------------------------------------
// Parsing and validating untrusted JSON (imports and localStorage)
// ---------------------------------------------------------------------------

export type ParseResult =
  { ok: true; templates: FlyerTemplate[] } | { ok: false; errors: string[] };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v != null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";

const ELEMENT_KINDS: readonly ElementKind[] = [
  "text",
  "rect",
  "shape",
  "group",
  "embed",
  "unsupported",
];
const TEXT_CLASSES: readonly TextClass[] = [
  "dollars",
  "cents",
  "price",
  "regular",
  "for",
  "unit",
  "size",
  "promo",
  "chinese",
  "english",
  "other",
];

class Checker {
  errors: string[] = [];
  fail(path: string, message: string) {
    this.errors.push(`${path}: ${message}`);
    return undefined;
  }

  box(v: unknown, path: string): Box | undefined {
    if (!isObj(v)) return this.fail(path, "expected a box");
    const { left, top, width, height } = v;
    if (!isNum(left) || !isNum(top) || !isNum(width) || !isNum(height)) {
      return this.fail(path, "left, top, width and height must be numbers");
    }
    if (width < 0 || height < 0) return this.fail(path, "negative size");
    return { left, top, width, height };
  }

  dims(v: unknown, path: string) {
    if (v === undefined) return undefined;
    if (!isObj(v) || !isNum(v.width) || !isNum(v.height)) {
      return this.fail(path, "expected { width, height }");
    }
    return { width: v.width, height: v.height };
  }

  region(v: unknown, path: string): Region | undefined {
    if (!isObj(v)) return this.fail(path, "expected a region");
    const box = this.box(v.box, `${path}.box`);
    if (!isStr(v.id) || !v.id) return this.fail(`${path}.id`, "missing");
    if (!isNum(v.rows) || !isNum(v.columns)) {
      return this.fail(path, "rows and columns must be numbers");
    }
    const overrides: Record<string, SlotOverride> = {};
    if (v.slotOverrides !== undefined) {
      if (!isObj(v.slotOverrides)) {
        return this.fail(`${path}.slotOverrides`, "expected an object");
      }
      for (const [key, o] of Object.entries(v.slotOverrides)) {
        if (!/^\d+-\d+$/.test(key) || !isObj(o)) {
          this.fail(`${path}.slotOverrides.${key}`, "invalid override");
          continue;
        }
        overrides[key] = {
          box:
            o.box == null
              ? undefined
              : this.box(o.box, `${path}.slotOverrides.${key}.box`),
          disabled: o.disabled === true ? true : undefined,
        };
      }
    }
    if (!box) return undefined;
    return {
      id: v.id,
      name: isStr(v.name) ? v.name : "",
      box,
      rows: v.rows,
      columns: v.columns,
      gapX: isNum(v.gapX) ? v.gapX : 0,
      gapY: isNum(v.gapY) ? v.gapY : 0,
      order: v.order === "columns" ? "columns" : "rows",
      slotOverrides: overrides,
    };
  }

  fingerprint(v: unknown, path: string): ElementFingerprint | undefined {
    if (!isObj(v)) return this.fail(path, "expected a fingerprint");
    if (!ELEMENT_KINDS.includes(v.kind as ElementKind)) {
      return this.fail(`${path}.kind`, "unknown element kind");
    }
    const relBox = this.box(v.relBox, `${path}.relBox`);
    if (!relBox) return undefined;
    const fill = v.fill;
    return {
      kind: v.kind as ElementKind,
      relBox,
      textClass: TEXT_CLASSES.includes(v.textClass as TextClass)
        ? (v.textClass as TextClass)
        : undefined,
      textSample: isStr(v.textSample) ? v.textSample.slice(0, 80) : undefined,
      fill:
        fill === "image" || fill === "video" || fill === "color"
          ? fill
          : undefined,
      inGroup: v.inGroup === true,
    };
  }

  page(v: unknown, path: string): PageTemplate | undefined {
    if (!isObj(v)) return this.fail(path, "expected a page");
    if (!Array.isArray(v.regions))
      return this.fail(`${path}.regions`, "expected a list");
    const regions = v.regions
      .map((r, i) => this.region(r, `${path}.regions[${i}]`))
      .filter((r): r is Region => r != null);
    const ids = new Set<string>();
    for (const r of regions) {
      if (ids.has(r.id))
        this.fail(`${path}.regions`, `duplicate region id "${r.id}"`);
      ids.add(r.id);
    }

    const slots: Record<string, SavedSlot> = {};
    if (!isObj(v.slots))
      return this.fail(`${path}.slots`, "expected an object");
    for (const [slotKey, s] of Object.entries(v.slots)) {
      const sPath = `${path}.slots.${slotKey}`;
      if (!isObj(s) || !isObj(s.fields)) {
        this.fail(sPath, "expected { fields }");
        continue;
      }
      const fields: SavedSlot["fields"] = {};
      for (const [role, f] of Object.entries(s.fields)) {
        if (!isFieldRole(role)) {
          this.fail(`${sPath}.fields.${role}`, "unknown field");
          continue;
        }
        if (!isObj(f)) {
          this.fail(`${sPath}.fields.${role}`, "expected a field");
          continue;
        }
        const fingerprint = this.fingerprint(
          f.fingerprint,
          `${sPath}.fields.${role}.fingerprint`,
        );
        if (fingerprint) {
          fields[role] = {
            fingerprint,
            status: f.status === "confirmed" ? "confirmed" : "suggested",
          };
        }
      }
      slots[slotKey] = { fields };
    }

    const counts: PageTemplate["countsByKind"] = {};
    if (isObj(v.countsByKind)) {
      for (const kind of ELEMENT_KINDS) {
        const n = v.countsByKind[kind];
        if (isNum(n)) counts[kind] = n;
      }
    }
    return {
      pageIdHint: isStr(v.pageIdHint) ? v.pageIdHint : undefined,
      dimensions: this.dims(v.dimensions, `${path}.dimensions`),
      elementCount: isNum(v.elementCount) ? v.elementCount : 0,
      countsByKind: counts,
      regions,
      slots,
    };
  }

  template(v: unknown, path: string): FlyerTemplate | undefined {
    if (!isObj(v)) return this.fail(path, "expected a template");
    if (v.schemaVersion !== TEMPLATE_SCHEMA_VERSION) {
      return this.fail(
        `${path}.schemaVersion`,
        `unsupported version ${String(v.schemaVersion)} (expected ${TEMPLATE_SCHEMA_VERSION})`,
      );
    }
    if (!isStr(v.id) || !v.id) return this.fail(`${path}.id`, "missing");
    if (!Array.isArray(v.pages) || v.pages.length === 0) {
      return this.fail(`${path}.pages`, "expected at least one page");
    }
    const pages = v.pages
      .map((p, i) => this.page(p, `${path}.pages[${i}]`))
      .filter((p): p is PageTemplate => p != null);
    const settings = isObj(v.settings) ? v.settings : {};
    const keywords = Array.isArray(settings.locationKeywords)
      ? settings.locationKeywords.filter(isStr)
      : [];
    const now = new Date().toISOString();
    return {
      schemaVersion: TEMPLATE_SCHEMA_VERSION,
      id: v.id,
      name: isStr(v.name) ? v.name : "",
      store: isStr(v.store) ? v.store : "",
      variant: isStr(v.variant) ? v.variant : "",
      notes: isStr(v.notes) ? v.notes : undefined,
      createdAt: isStr(v.createdAt) ? v.createdAt : now,
      updatedAt: isStr(v.updatedAt) ? v.updatedAt : now,
      settings: { locationKeywords: keywords },
      pages,
    };
  }
}

/**
 * Parses templates from JSON text. Accepts an export file or a single
 * template. Any structural error rejects the whole input, so a bad import
 * never half-overwrites saved templates.
 */
export function parseTemplates(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return {
      ok: false,
      errors: [`JSON: ${e instanceof Error ? e.message : String(e)}`],
    };
  }
  const checker = new Checker();
  let list: unknown[];
  if (isObj(data) && data.format === EXPORT_FORMAT) {
    if (!Array.isArray(data.templates)) {
      return { ok: false, errors: ["templates: expected a list"] };
    }
    list = data.templates;
  } else if (isObj(data) && "pages" in data) {
    list = [data];
  } else if (Array.isArray(data)) {
    list = data;
  } else {
    return { ok: false, errors: ["Not a Lucky Flyer template file"] };
  }
  const templates = list
    .map((t, i) => checker.template(t, `templates[${i}]`))
    .filter((t): t is FlyerTemplate => t != null);
  if (checker.errors.length > 0) {
    return { ok: false, errors: checker.errors };
  }
  return { ok: true, templates };
}
