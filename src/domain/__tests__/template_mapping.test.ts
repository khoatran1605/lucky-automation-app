import { detectSlotElements } from "src/domain/detection";
import { computeSlots } from "src/domain/grid";
import type { MapperState } from "src/domain/mapper_state";
import { initialMapperState, mapperReducer } from "src/domain/mapper_state";
import { exportTemplates, parseTemplates } from "src/domain/template";
import {
  copySlotLayout,
  createTemplate,
  restorePageTemplate,
  toPageTemplate,
} from "src/domain/template_mapping";
import { productCard, scaled, snapshotOf, text } from "./fixtures";

function mappedState(): MapperState {
  let state = mapperReducer(initialMapperState, {
    type: "addRegion",
    box: { left: 0, top: 0, width: 500, height: 250 },
    rows: 1,
    columns: 2,
  });
  const assign = (
    role: Parameters<typeof mapperReducer>[1] & { type: "assign" },
  ) => (state = mapperReducer(state, role));
  assign({
    type: "assign",
    slotId: "r1:0-0",
    role: "productImage",
    elementKey: "1",
  });
  assign({ type: "assign", slotId: "r1:0-0", role: "nameEn", elementKey: "2" });
  assign({
    type: "assign",
    slotId: "r1:0-0",
    role: "priceDollar",
    elementKey: "5",
  });
  assign({
    type: "assign",
    slotId: "r1:0-0",
    role: "priceCents",
    elementKey: "6",
  });
  return state;
}

describe("templates", () => {
  const original = snapshotOf([...productCard(0, 0), ...productCard(250, 0)]);

  it("saves fingerprints, not element keys", () => {
    const page = toPageTemplate(mappedState(), original);
    const field = page.slots["r1:0-0"]?.fields.priceCents;
    expect(field?.fingerprint).toMatchObject({
      kind: "text",
      textClass: "cents",
      textSample: "99",
    });
    expect(JSON.stringify(page)).not.toContain("elementKey");
  });

  it("restores onto a copy where layers were reordered and new ones added", () => {
    const page = toPageTemplate(mappedState(), original);
    // Same design, but with an extra element first and the card's layers reversed.
    const copy = snapshotOf([
      text(600, 600, 50, 20, "new"),
      ...productCard(0, 0).reverse(),
      ...productCard(250, 0),
    ]);
    const { state, report } = restorePageTemplate(page, copy, []);
    const fields = state.assignments["r1:0-0"];
    expect(
      copy.byKey.get(fields?.priceCents?.elementKey ?? "")?.text?.plaintext,
    ).toBe("99");
    expect(
      copy.byKey.get(fields?.nameEn?.elementKey ?? "")?.text?.plaintext,
    ).toBe("Fuji Apple");
    expect(report).toMatchObject({ status: "valid", matched: 4, total: 4 });
  });

  it("asks for review when a mapped element is gone", () => {
    const page = toPageTemplate(mappedState(), original);
    const changed = snapshotOf([
      ...productCard(0, 0).filter((_, i) => i !== 5),
      ...productCard(250, 0),
    ]);
    const { report } = restorePageTemplate(page, changed, []);
    expect(report.status).toBe("needs_review");
    expect(report.issues).toContainEqual({
      type: "field_missing",
      slotId: "r1:0-0",
      role: "priceCents",
      sample: "99",
    });
  });

  it("scales regions when the page was resized in proportion", () => {
    const page = toPageTemplate(mappedState(), original);
    const bigger = snapshotOf(
      scaled([...productCard(0, 0), ...productCard(250, 0)], 2),
      2000,
      2000,
    );
    const { state, report } = restorePageTemplate(page, bigger, []);
    expect(state.regions[0]?.box).toEqual({
      left: 0,
      top: 0,
      width: 1000,
      height: 500,
    });
    expect(report).toMatchObject({ status: "needs_review", matched: 4 });
    expect(report.issues).toEqual([
      expect.objectContaining({ type: "page_resized", scaled: true }),
    ]);
  });

  it("marks a page with different proportions as invalid", () => {
    const page = toPageTemplate(mappedState(), original);
    const { report } = restorePageTemplate(
      page,
      snapshotOf(productCard(0, 0), 1000, 3000),
      [],
    );
    expect(report.status).toBe("invalid");
  });

  it("copies a slot's mapping to slots with the same layout", () => {
    const state = mappedState();
    const detection = detectSlotElements(original, computeSlots(state.regions));
    const result = copySlotLayout(
      "r1:0-0",
      ["r1:0-1"],
      state,
      original,
      detection,
    );
    const fields = result["r1:0-1"];
    expect(
      original.byKey.get(fields?.priceDollar?.elementKey ?? "")?.text
        ?.plaintext,
    ).toBe("3");
    expect(fields?.priceDollar?.status).toBe("suggested");
    expect(fields?.productImage?.elementKey).toBe("9");
  });

  it("round-trips through JSON export and import", () => {
    const template = createTemplate(
      { name: "Weekly", store: "Calgary", variant: "Christmas" },
      mappedState(),
      original,
    );
    const parsed = parseTemplates(exportTemplates([template]));
    expect(parsed).toEqual({ ok: true, templates: [template] });
  });

  it("rejects malformed imports with readable errors", () => {
    expect(parseTemplates("{ not json")).toMatchObject({ ok: false });
    const bad = parseTemplates(
      JSON.stringify({ schemaVersion: 99, id: "x", pages: [] }),
    );
    expect(bad.ok).toBe(false);
    const wrongField = parseTemplates(
      JSON.stringify({
        schemaVersion: 1,
        id: "t",
        pages: [
          { regions: [], slots: { "r1:0-0": { fields: { price: {} } } } },
        ],
      }),
    );
    expect(wrongField).toMatchObject({
      ok: false,
      errors: [expect.stringContaining("unknown field")],
    });
  });
});
