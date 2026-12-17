import type { DesignEditing } from "@canva/design";
import { openDesign } from "@canva/design";
import type { ApplyRequest } from "src/canva/apply_product_update";
import {
  applyProductUpdate,
  findElement,
  writeText,
} from "src/canva/apply_product_update";
import { toRawPage } from "src/canva/read_page";
import { image, productCard, text } from "src/domain/__tests__/fixtures";
import { cardsTemplate, twoCards } from "src/domain/__tests__/product_fixtures";
import { buildSnapshot } from "src/domain/page_snapshot";
import type { RawElement } from "src/domain/page_snapshot";
import type { ProductInputs } from "src/domain/product_update";
import {
  planProductUpdate,
  resolveProductSlot,
} from "src/domain/product_update";
import { MockRichtext, sdkPage, withRegions } from "./sdk_mock";

const SLOT = "r1:0-0";

/** Opens one persistent mock page; every session sees the same elements. */
function mockDesign(elements: RawElement[]) {
  const page = sdkPage(elements) as DesignEditing.AbsolutePage;
  const sync = jest.fn().mockResolvedValue(undefined);
  jest
    .mocked(openDesign)
    .mockImplementation(async (_opts, callback) =>
      callback({ page, sync, helpers: {} } as never),
    );
  const textOf = (key: string) => {
    const el = findElement(page, key);
    if (el?.type !== "text") throw new Error(`no text at ${key}`);
    return el.text as unknown as MockRichtext;
  };
  return { page, sync, textOf };
}

/** The plan the user would review for these inputs on this page. */
function review(
  page: DesignEditing.AbsolutePage,
  inputs: ProductInputs,
): ApplyRequest {
  const template = cardsTemplate();
  const snapshot = buildSnapshot(toRawPage(page));
  if (!snapshot) throw new Error("unsupported");
  const reviewed = planProductUpdate(
    resolveProductSlot(template, snapshot, SLOT),
    inputs,
  );
  return { template, slotId: SLOT, inputs, reviewed };
}

describe("findElement", () => {
  it("finds top-level elements and group children by key", () => {
    const page = sdkPage([
      text(0, 0, 10, 10, "a"),
      {
        kind: "group",
        locked: false,
        rotation: 0,
        transparency: 0,
        left: 0,
        top: 20,
        width: 50,
        height: 20,
        children: [image(0, 0, 10, 10), text(20, 0, 30, 20, "b")],
      },
    ]) as DesignEditing.AbsolutePage;
    const child = findElement(page, "2.2");
    expect(child?.type === "text" && child.text.readPlaintext()).toBe("b");
    expect(findElement(page, "1")?.type).toBe("text");
    expect(findElement(page, "3")).toBeUndefined();
    expect(findElement(page, "1.1")).toBeUndefined();
    expect(findElement(page, "x")).toBeUndefined();
  });
});

describe("writeText", () => {
  it("keeps mixed formatting by replacing only changed characters", () => {
    const range = new MockRichtext([
      { text: "$", formatting: { fontSize: 20, color: "#d00000" } },
      { text: "4", formatting: { fontSize: 64, color: "#d00000" } },
      { text: ".99", formatting: { fontSize: 28, color: "#d00000" } },
    ]);
    expect(writeText(range as never, "$4.99", "$5.49")).toBe("ok");
    expect(range.readPlaintext()).toBe("$5.49");
    expect(range.readTextRegions()).toEqual([
      { text: "$", formatting: { fontSize: 20, color: "#d00000" } },
      { text: "5", formatting: { fontSize: 64, color: "#d00000" } },
      { text: ".49", formatting: { fontSize: 28, color: "#d00000" } },
    ]);
    expect(range.calls).toEqual(['replace 3,2 "49"', 'replace 1,1 "5"']);
  });

  it("splits a full rewrite at formatting boundaries", () => {
    const range = new MockRichtext([
      { text: "4", formatting: { fontSize: 64 } },
      { text: "99", formatting: { fontSize: 28 } },
    ]);
    expect(writeText(range as never, "499", "512")).toBe("ok");
    expect(range.readTextRegions()).toEqual([
      { text: "5", formatting: { fontSize: 64 } },
      { text: "12", formatting: { fontSize: 28 } },
    ]);
  });

  it("puts back inline formatting and a uniform font size if Canva drops them", () => {
    const range = new MockRichtext([
      {
        text: "Navel Orange",
        formatting: { fontSize: 22, fontWeight: "bold", color: "#333333" },
      },
    ]);
    range.inheritFormatting = false;
    expect(writeText(range as never, "Navel Orange", "Cara Orange")).toBe("ok");
    expect(range.readTextRegions()).toEqual([
      {
        text: "Cara Orange",
        formatting: { fontSize: 22, fontWeight: "bold", color: "#333333" },
      },
    ]);
    expect(range.calls).toContain("formatParagraph");
  });

  it("reports formatting it can't put back on mixed-size text", () => {
    const range = new MockRichtext([
      { text: "4", formatting: { fontSize: 64 } },
      { text: "99", formatting: { fontSize: 28 } },
    ]);
    range.inheritFormatting = false;
    expect(writeText(range as never, "499", "549")).toBe("formatting_changed");
  });
});

describe("applyProductUpdate", () => {
  it("writes the reviewed changes, keeps formatting and syncs once", async () => {
    const { page, sync, textOf } = mockDesign(twoCards());
    const request = review(page, { nameEn: "Cara Cara Orange", price: "5.49" });
    expect(request.reviewed.canApply).toBe(true);

    const result = await applyProductUpdate(request);

    expect(result).toMatchObject({ status: "applied" });
    expect(sync).toHaveBeenCalledTimes(1);
    expect(textOf("2").readPlaintext()).toBe("Cara Cara Orange");
    expect(textOf("2").readTextRegions()[0]?.formatting).toMatchObject({
      fontSize: 22,
      fontWeight: "bold",
    });
    expect(textOf("5").readPlaintext()).toBe("5");
    expect(textOf("6").readPlaintext()).toBe("49");
    // Nothing else on the page changed, including the other product.
    expect(textOf("3").readPlaintext()).toBe("脐橙");
    expect(textOf("4").readPlaintext()).toBe("Reg. $4.99");
    expect(textOf("10").readPlaintext()).toBe("Fuji Apple");
    expect(textOf("13").readPlaintext()).toBe("3");
  });

  it("writes into group children without touching the group", async () => {
    const elements = twoCards();
    const name = elements[1] as RawElement;
    elements[1] = {
      kind: "group",
      locked: false,
      rotation: 0,
      transparency: 0,
      left: name.left,
      top: name.top,
      width: name.width,
      height: name.height,
      children: [{ ...name, left: 0, top: 0 }],
    };
    const { page, sync, textOf } = mockDesign(elements);
    const request = review(page, { nameEn: "Blood Orange" });
    // The template was saved without the group; the fingerprint still finds it.
    expect(request.reviewed.changes).toMatchObject([{ elementKey: "2.1" }]);
    expect(await applyProductUpdate(request)).toMatchObject({
      status: "applied",
    });
    expect(sync).toHaveBeenCalledTimes(1);
    expect(textOf("2.1").readPlaintext()).toBe("Blood Orange");
  });

  it("doesn't sync when the page changed after the review", async () => {
    const { page, sync, textOf } = mockDesign(twoCards());
    const request = review(page, { price: "5.49" });
    // Someone edits the cents in Canva between review and apply.
    textOf("6").replaceText({ index: 0, length: 2 }, "89");

    const result = await applyProductUpdate(request);

    expect(result.status).toBe("stale");
    expect(sync).not.toHaveBeenCalled();
    expect(textOf("5").readPlaintext()).toBe("3");
  });

  it("doesn't sync when validation fails in the session", async () => {
    const elements = twoCards();
    const { page, sync } = mockDesign(elements);
    const request = review(page, { nameEn: "Lemon" });
    // The page gets locked after the review.
    Object.assign(page, { locked: true });

    const result = await applyProductUpdate(request);

    expect(result.status).toBe("blocked");
    expect(sync).not.toHaveBeenCalled();
  });

  it("doesn't sync when a write can't keep its formatting", async () => {
    const elements = twoCards();
    elements[4] = withRegions(elements[4] as RawElement, [
      { text: "1", formatting: { fontSize: 64 } },
      { text: "2", formatting: { fontSize: 40 } },
    ]);
    // The template is saved from this page so the dollars read "12".
    const { page, sync, textOf } = mockDesign(elements);
    const template = cardsTemplate(undefined, elements);
    const snapshot = buildSnapshot(toRawPage(page));
    if (!snapshot) throw new Error("unsupported");
    const inputs = { price: "34.99" };
    const reviewed = planProductUpdate(
      resolveProductSlot(template, snapshot, SLOT),
      inputs,
    );
    textOf("5").inheritFormatting = false;

    const result = await applyProductUpdate({
      template,
      slotId: SLOT,
      inputs,
      reviewed,
    });

    expect(result).toMatchObject({
      status: "not_applied",
      role: "priceDollar",
      reason: "formatting_changed",
    });
    expect(sync).not.toHaveBeenCalled();
  });

  it("reports unsupported pages and SDK errors without syncing", async () => {
    const sync = jest.fn();
    jest
      .mocked(openDesign)
      .mockImplementationOnce(async (_o, callback) =>
        callback({ page: { type: "unsupported" }, sync } as never),
      );
    const request = review(sdkPage(twoCards()) as never, { nameEn: "Lemon" });
    expect(await applyProductUpdate(request)).toEqual({
      status: "unsupported_page",
    });

    jest.mocked(openDesign).mockRejectedValueOnce(new Error("offline"));
    expect(await applyProductUpdate(request)).toEqual({
      status: "error",
      message: "offline",
    });
    expect(sync).not.toHaveBeenCalled();
  });

  it("refuses an empty plan", async () => {
    const { page, sync } = mockDesign([
      ...productCard(0, 0),
      ...productCard(250, 0),
    ]);
    const request = review(page, {});
    expect((await applyProductUpdate(request)).status).toBe("blocked");
    expect(sync).not.toHaveBeenCalled();
  });
});
