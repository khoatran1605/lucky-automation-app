import { detectSlotElements } from "src/domain/detection";
import type { Region } from "src/domain/grid";
import { computeSlots } from "src/domain/grid";
import {
  suggestRoles,
  suggestRolesForLayout,
} from "src/domain/role_suggestion";
import { DEFAULT_LOCATION_KEYWORDS } from "src/domain/text_patterns";
import { colorRect, group, productCard, snapshotOf, text } from "./fixtures";

const region: Region = {
  id: "r1",
  name: "",
  box: { left: 0, top: 0, width: 750, height: 250 },
  rows: 1,
  columns: 3,
  gapX: 0,
  gapY: 0,
  order: "rows",
  slotOverrides: {},
};
const options = { locationKeywords: DEFAULT_LOCATION_KEYWORDS };

function setup(elements: Parameters<typeof snapshotOf>[0]) {
  const snapshot = snapshotOf(elements);
  const detection = detectSlotElements(snapshot, computeSlots([region]));
  return { snapshot, detection };
}

const byRole = (list: { role: string; elementKey: string }[]) =>
  Object.fromEntries(list.map((s) => [s.role, s.elementKey]));

describe("suggestRoles", () => {
  it("recognises a typical product card", () => {
    const { snapshot, detection } = setup(productCard(0, 0));
    const d = detection.slots["r1:0-0"];
    if (!d) throw new Error("no slot");
    expect(byRole(suggestRoles(snapshot, d, options))).toEqual({
      productImage: "1",
      nameEn: "2",
      nameZh: "3",
      regularPrice: "4",
      priceDollar: "5",
      priceCents: "6",
      unit: "7",
      size: "8",
    });
  });

  it("uses strikethrough formatting to find the regular price", () => {
    const { snapshot, detection } = setup([
      text(10, 10, 100, 40, "$2.99", { fontSize: 40 }),
      text(10, 60, 100, 20, "$3.49", { fontSize: 14, strikethrough: true }),
    ]);
    const d = detection.slots["r1:0-0"];
    if (!d) throw new Error("no slot");
    expect(byRole(suggestRoles(snapshot, d, options))).toMatchObject({
      priceDollar: "1",
      regularPrice: "2",
    });
  });

  it("prefers a small group for badges and finds FOR quantities", () => {
    const { snapshot, detection } = setup([
      group(150, 150, 80, 40, [
        colorRect(0, 0, 80, 40),
        text(5, 10, 70, 20, "SALE"),
      ]),
      text(10, 10, 60, 20, "2 FOR"),
      text(10, 200, 120, 20, "Calgary only"),
    ]);
    const d = detection.slots["r1:0-0"];
    if (!d) throw new Error("no slot");
    expect(byRole(suggestRoles(snapshot, d, options))).toEqual({
      promoBadge: "1",
      forQuantity: "2",
      locationBadge: "3",
    });
  });
});

describe("suggestRolesForLayout", () => {
  it("uses the repeated layout to settle an ambiguous slot", () => {
    // In the third card both English texts look like names; the layout of
    // the other two cards says the name sits under the image.
    const third = [
      ...productCard(500, 0, { en: "Gala Apple", zh: "嘎啦苹果" }).filter(
        (_, i) => i !== 7,
      ),
      text(660, 100, 80, 16, "Product of Canada", { fontSize: 22 }),
    ];
    const { snapshot, detection } = setup([
      ...productCard(0, 0),
      ...productCard(250, 0),
      ...third,
    ]);
    const result = suggestRolesForLayout(
      snapshot,
      Object.values(detection.slots),
      options,
    );
    const nameEn = result["r1:0-2"]?.find((s) => s.role === "nameEn");
    expect(snapshot.byKey.get(nameEn?.elementKey ?? "")?.text?.plaintext).toBe(
      "Gala Apple",
    );
    expect(nameEn?.reasons).toContain("repeated_layout");
    for (const list of Object.values(result)) {
      for (const s of list) expect(s.confidence).toBeLessThanOrEqual(1);
    }
  });
});
