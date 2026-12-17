import type { Region } from "src/domain/grid";
import {
  cellBox,
  computeSlots,
  moveRegion,
  parseSlotId,
  pruneOverrides,
  sanitizeRegion,
} from "src/domain/grid";

const region = (patch: Partial<Region> = {}): Region => ({
  id: "r1",
  name: "",
  box: { left: 0, top: 0, width: 220, height: 100 },
  rows: 2,
  columns: 2,
  gapX: 20,
  gapY: 0,
  order: "rows",
  slotOverrides: {},
  ...patch,
});

describe("grid", () => {
  it("divides a region into cells with gaps", () => {
    expect(cellBox(region(), 0, 1)).toEqual({
      left: 120,
      top: 0,
      width: 100,
      height: 50,
    });
    expect(cellBox(region(), 1, 0)).toEqual({
      left: 0,
      top: 50,
      width: 100,
      height: 50,
    });
  });

  it("numbers slots across regions and skips disabled slots", () => {
    const slots = computeSlots([
      region({ slotOverrides: { "0-1": { disabled: true } } }),
      region({ id: "r2", rows: 1, columns: 1 }),
    ]);
    expect(slots.map((s) => s.number)).toEqual([1, undefined, 2, 3, 4]);
    expect(slots[4]?.id).toBe("r2:0-0");
  });

  it("numbers column by column when asked", () => {
    const slots = computeSlots([region({ order: "columns" })]);
    expect(slots.map((s) => s.id)).toEqual([
      "r1:0-0",
      "r1:1-0",
      "r1:0-1",
      "r1:1-1",
    ]);
  });

  it("uses slot overrides and moves them with the region", () => {
    const r = region({
      slotOverrides: {
        "0-0": { box: { left: 10, top: 10, width: 50, height: 20 } },
      },
    });
    expect(computeSlots([r])[0]).toMatchObject({
      adjusted: true,
      box: { left: 10, top: 10, width: 50, height: 20 },
    });
    const moved = moveRegion(r, {
      left: 100,
      top: 100,
      width: 440,
      height: 100,
    });
    expect(moved.slotOverrides["0-0"]?.box).toEqual({
      left: 120,
      top: 110,
      width: 100,
      height: 20,
    });
  });

  it("sanitises bad input and drops overrides for removed cells", () => {
    const r = sanitizeRegion(region({ rows: 0, columns: 99, gapX: -5 }));
    expect(r.rows).toBe(1);
    expect(r.columns).toBe(20);
    expect(r.gapX).toBe(0);
    const pruned = pruneOverrides(
      region({
        rows: 1,
        slotOverrides: { "1-0": { disabled: true }, "0-0": { disabled: true } },
      }),
    );
    expect(Object.keys(pruned.slotOverrides)).toEqual(["0-0"]);
  });

  it("parses slot ids", () => {
    expect(parseSlotId("r12:3-4")).toEqual({
      regionId: "r12",
      row: 3,
      column: 4,
    });
    expect(parseSlotId("nope")).toBeUndefined();
  });
});
