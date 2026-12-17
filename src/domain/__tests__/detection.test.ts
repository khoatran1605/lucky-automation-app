import { detectSlotElements } from "src/domain/detection";
import { computeSlots } from "src/domain/grid";
import type { Region } from "src/domain/grid";
import { colorRect, group, productCard, snapshotOf, text } from "./fixtures";

const grid = (patch: Partial<Region> = {}): Region => ({
  id: "r1",
  name: "",
  box: { left: 0, top: 100, width: 500, height: 250 },
  rows: 1,
  columns: 2,
  gapX: 0,
  gapY: 0,
  order: "rows",
  slotOverrides: {},
  ...patch,
});

const keysIn = (d: ReturnType<typeof detectSlotElements>, slotId: string) =>
  d.slots[slotId]?.candidates.map((c) => c.elementKey) ?? [];

describe("detectSlotElements", () => {
  it("assigns each product's elements to its slot and ignores headers", () => {
    const s = snapshotOf([
      text(0, 0, 1000, 80, "LUCKY SUPERMARKET"), // header, outside all slots
      ...productCard(0, 100),
      ...productCard(250, 100),
    ]);
    const d = detectSlotElements(s, computeSlots([grid()]));
    expect(keysIn(d, "r1:0-0")).toEqual([
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
    ]);
    expect(keysIn(d, "r1:0-1")).toHaveLength(8);
    expect(d.outsideKeys).toContain("1");
  });

  it("excludes shared backgrounds larger than a slot", () => {
    const s = snapshotOf([colorRect(0, 100, 500, 250), ...productCard(0, 100)]);
    const d = detectSlotElements(s, computeSlots([grid()]));
    expect(keysIn(d, "r1:0-0")).not.toContain("1");
    expect(d.slots["r1:0-0"]?.excluded).toContainEqual({
      elementKey: "1",
      reason: "shared_background",
    });
    expect(d.sharedKeys).toEqual(["1"]);
  });

  it("checks the children of a group that spans several slots", () => {
    const s = snapshotOf([
      group(0, 100, 500, 250, [
        text(10, 10, 100, 20, "Left"),
        text(260, 10, 100, 20, "Right"),
      ]),
    ]);
    const d = detectSlotElements(s, computeSlots([grid()]));
    expect(keysIn(d, "r1:0-0")).toEqual(["1.1"]);
    expect(keysIn(d, "r1:0-1")).toEqual(["1.2"]);
    expect(d.slots["r1:0-0"]?.excluded[0]?.reason).toBe("spanning_group");
  });

  it("flags elements that straddle slots or sit partly inside", () => {
    const s = snapshotOf([
      text(200, 120, 100, 20, "half and half"),
      text(240, 160, 100, 20, "mostly right"),
    ]);
    const d = detectSlotElements(s, computeSlots([grid()]));
    const flags = (key: string) =>
      Object.values(d.slots)
        .flatMap((x) => x.candidates)
        .find((c) => c.elementKey === key)?.flags;
    expect(flags("1")).toEqual(["partially_inside", "straddles_slots"]);
    expect(flags("2")).toEqual([]);
  });

  it("flags stacked elements of the same type", () => {
    const s = snapshotOf([
      text(10, 110, 100, 20, "$3.99"),
      text(12, 111, 100, 20, "$3.99"),
    ]);
    const d = detectSlotElements(s, computeSlots([grid()]));
    expect(
      d.slots["r1:0-0"]?.candidates.every((c) =>
        c.flags.includes("overlaps_similar"),
      ),
    ).toBe(true);
  });

  it("skips disabled slots", () => {
    const s = snapshotOf(productCard(250, 100));
    const d = detectSlotElements(
      s,
      computeSlots([grid({ slotOverrides: { "0-1": { disabled: true } } })]),
    );
    expect(d.slots["r1:0-1"]).toBeUndefined();
  });
});
