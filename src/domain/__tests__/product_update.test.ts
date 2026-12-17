import type { RawElement } from "src/domain/page_snapshot";
import {
  currentValues,
  fieldAvailability,
  planProductUpdate,
  resolveProductSlot,
  samePlan,
  updatableSlots,
} from "src/domain/product_update";
import type { FlyerTemplate } from "src/domain/template";
import { productCard, scaled, snapshotOf, text } from "./fixtures";
import { cardsTemplate, confirmedState, twoCards } from "./product_fixtures";

const SLOT = "r1:0-0";

function resolve(template: FlyerTemplate, elements: RawElement[] = twoCards()) {
  return resolveProductSlot(template, snapshotOf(elements), SLOT);
}

function withLock(elements: RawElement[], index: number): RawElement[] {
  return elements.map((el, i) => (i === index ? { ...el, locked: true } : el));
}

describe("resolveProductSlot", () => {
  it("finds every confirmed text field of the slot", () => {
    const res = resolve(cardsTemplate());
    expect(res.pageProblems).toEqual([]);
    expect(res.report.status).toBe("valid");
    expect(res.slotNumber).toBe(1);
    expect(res.targets.nameEn).toMatchObject({
      state: "ok",
      elementKey: "2",
      text: "Navel Orange",
    });
    expect(res.targets.priceCents).toMatchObject({ state: "ok", text: "99" });
    expect(res.targets.forQuantity).toMatchObject({
      state: "problem",
      problem: "not_mapped",
    });
    expect(currentValues(res)).toEqual({
      nameEn: "Navel Orange",
      nameZh: "脐橙",
      size: "Approx. 2 lb",
      price: "3.99",
      regularPrice: "4.99",
      unit: "/lb",
    });
  });

  it("finds fields by fingerprint, not layer order", () => {
    const reordered = [
      text(600, 600, 50, 20, "new layer"),
      ...productCard(0, 0, { en: "Navel Orange", zh: "脐橙" }).reverse(),
      ...productCard(250, 0),
    ];
    const res = resolve(cardsTemplate(), reordered);
    expect(res.targets.nameEn).toMatchObject({
      state: "ok",
      text: "Navel Orange",
    });
    // Layer keys changed, the text found did not.
    expect(res.targets.nameEn).not.toMatchObject({ elementKey: "2" });
    expect(res.targets.priceDollar).toMatchObject({ state: "ok", text: "3" });
  });

  it("only writes confirmed mappings", () => {
    const template = cardsTemplate();
    const field = template.pages[0]?.slots[SLOT]?.fields.nameEn;
    if (!field) throw new Error("fixture");
    field.status = "suggested";
    const res = resolve(template);
    expect(res.targets.nameEn).toMatchObject({ problem: "not_confirmed" });
    expect(fieldAvailability(res, "nameEn")).toMatchObject({
      state: "blocked",
      reason: { type: "target", role: "nameEn", problem: "not_confirmed" },
    });
  });

  it("flags locked elements", () => {
    const res = resolve(cardsTemplate(), withLock(twoCards(), 4));
    expect(res.targets.priceDollar).toMatchObject({ problem: "locked" });
    // The price needs both dollars and cents, so it is blocked as a whole.
    expect(fieldAvailability(res, "price").state).toBe("blocked");
    expect(fieldAvailability(res, "nameEn").state).toBe("editable");
  });

  it("flags elements in a locked group", () => {
    const elements = twoCards();
    const name = elements[1] as RawElement;
    const grouped: RawElement = {
      kind: "group",
      locked: true,
      rotation: 0,
      transparency: 0,
      left: name.left,
      top: name.top,
      width: name.width,
      height: name.height,
      children: [{ ...name, left: 0, top: 0 }],
    };
    elements[1] = grouped;
    const res = resolve(cardsTemplate(), elements);
    expect(res.targets.nameEn).toMatchObject({ problem: "locked" });
  });

  it("flags missing and weakly matched elements", () => {
    const elements = twoCards().filter((_, i) => i !== 1);
    const res = resolve(cardsTemplate(), elements);
    const target = res.targets.nameEn;
    expect(target?.state).toBe("problem");
    expect(["missing", "weak_match"]).toContain(
      target?.state === "problem" ? target.problem : undefined,
    );
  });

  it("flags ambiguous elements stacked on each other", () => {
    const elements = twoCards();
    elements.splice(5, 0, { ...(elements[4] as RawElement) });
    const res = resolve(cardsTemplate(), elements);
    expect(res.targets.priceDollar).toMatchObject({ problem: "ambiguous" });
  });

  it("flags a field mapped to something that isn't text", () => {
    const template = cardsTemplate(
      confirmedState([
        ["nameEn", 1], // the product image
        ["priceDollar", 5],
      ]),
    );
    const res = resolve(template);
    expect(res.targets.nameEn).toMatchObject({ problem: "not_text" });
  });

  it("blocks everything on a locked page or a template that doesn't fit", () => {
    const locked = resolveProductSlot(
      cardsTemplate(),
      { ...snapshotOf(twoCards()), locked: true },
      SLOT,
    );
    expect(locked.pageProblems).toContain("page_locked");
    expect(fieldAvailability(locked, "nameEn")).toEqual({
      state: "blocked",
      reason: { type: "page" },
    });

    const squashed = scaled(twoCards(), 1).map((el) => ({
      ...el,
      width: el.width * 0.5,
    }));
    const res = resolveProductSlot(
      cardsTemplate(),
      snapshotOf(squashed, 500, 1000),
      SLOT,
    );
    expect(res.pageProblems).toContain("template_invalid");
  });

  it("reports a slot that isn't in the template", () => {
    const res = resolveProductSlot(
      cardsTemplate(),
      snapshotOf(twoCards()),
      "r9:0-0",
    );
    expect(res.pageProblems).toEqual(["slot_not_found"]);
  });

  it("lists slots the editor can update, with their names", () => {
    expect(updatableSlots(cardsTemplate())).toEqual([
      { slotId: "r1:0-0", number: 1, sample: "Navel Orange" },
      { slotId: "r1:0-1", number: 2, sample: "Fuji Apple" },
    ]);
  });
});

describe("planProductUpdate", () => {
  const res = () => resolve(cardsTemplate());

  it("writes only the fields that changed", () => {
    const r = res();
    const plan = planProductUpdate(r, {
      ...currentValues(r),
      nameEn: "Cara Cara Orange",
      price: "$5.49",
    });
    expect(plan.errors).toEqual({});
    expect(plan.canApply).toBe(true);
    expect(plan.changes).toEqual([
      {
        field: "nameEn",
        role: "nameEn",
        elementKey: "2",
        before: "Navel Orange",
        after: "Cara Cara Orange",
      },
      {
        field: "price",
        role: "priceDollar",
        elementKey: "5",
        before: "3",
        after: "5",
      },
      {
        field: "price",
        role: "priceCents",
        elementKey: "6",
        before: "99",
        after: "49",
      },
    ]);
  });

  it("writes only the part of a split price that changed", () => {
    const plan = planProductUpdate(res(), { price: "3.49" });
    expect(plan.changes.map((c) => [c.role, c.after])).toEqual([
      ["priceCents", "49"],
    ]);
  });

  it("keeps the wording around a regular price", () => {
    const plan = planProductUpdate(res(), { regularPrice: "5.99" });
    expect(plan.changes).toMatchObject([
      { role: "regularPrice", before: "Reg. $4.99", after: "Reg. $5.99" },
    ]);
  });

  it("does nothing when values are unchanged, however they are typed", () => {
    const plan = planProductUpdate(res(), {
      ...currentValues(res()),
      price: "$3.99",
      regularPrice: "$4.99",
    });
    expect(plan.changes).toEqual([]);
    expect(plan.canApply).toBe(false);
  });

  it("validates inputs", () => {
    const plan = planProductUpdate(res(), {
      nameEn: "  ",
      price: "3.999",
      regularPrice: "abc",
      size: "x".repeat(201),
    });
    expect(plan.errors).toEqual({
      nameEn: "empty",
      price: "too_many_decimals",
      regularPrice: "invalid",
      size: "too_long",
    });
    expect(plan.canApply).toBe(false);
  });

  it("refuses to write a field that is blocked or not mapped", () => {
    const r = resolve(cardsTemplate(), withLock(twoCards(), 1));
    const plan = planProductUpdate(r, { nameEn: "Lemon", forQuantity: "2" });
    expect(plan.errors).toEqual({ nameEn: "blocked", forQuantity: "blocked" });
    expect(plan.canApply).toBe(false);
  });

  it("writes a full price into a single price element", () => {
    const elements = [
      text(10, 150, 230, 24, "Kiwi", { fontSize: 22 }),
      text(150, 20, 90, 70, "$3.99", { fontSize: 48 }),
      text(260, 150, 230, 24, "Plum", { fontSize: 22 }),
      text(400, 20, 90, 70, "$1.99", { fontSize: 48 }),
    ];
    const state = confirmedState([]);
    const template = cardsTemplate(
      [
        ["r1:0-0", "1", "2"],
        ["r1:0-1", "3", "4"],
      ].reduce(
        (s, [slotId, name, price]) => ({
          ...s,
          assignments: {
            ...s.assignments,
            [slotId as string]: {
              nameEn: { elementKey: name as string, status: "confirmed" },
              priceDollar: { elementKey: price as string, status: "confirmed" },
            },
          },
        }),
        state,
      ),
      elements,
    );
    const r = resolve(template, elements);
    expect(currentValues(r).price).toBe("3.99");
    const plan = planProductUpdate(r, { price: "4.5" });
    expect(plan.changes).toMatchObject([
      { role: "priceDollar", before: "$3.99", after: "$4.50" },
    ]);
  });

  it("needs a cents element to write cents", () => {
    const template = cardsTemplate(
      confirmedState([
        ["nameEn", 2],
        ["priceDollar", 5],
      ]),
    );
    const r = resolve(template);
    expect(currentValues(r).price).toBe("3.00");
    expect(planProductUpdate(r, { price: "5.49" }).errors).toEqual({
      price: "cents_not_mapped",
    });
    expect(planProductUpdate(r, { price: "5" }).changes).toMatchObject([
      { role: "priceDollar", before: "3", after: "5" },
    ]);
  });

  it("compares plans by what they write", () => {
    const a = planProductUpdate(res(), { price: "5.49" });
    const b = planProductUpdate(res(), { price: "5.49" });
    const c = planProductUpdate(res(), { price: "5.59" });
    expect(samePlan(a, b)).toBe(true);
    expect(samePlan(a, c)).toBe(false);
    expect(samePlan(a, { ...b, changes: b.changes.slice(1) })).toBe(false);
  });
});
