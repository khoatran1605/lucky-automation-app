import { buildSnapshot, groupChildTransform } from "src/domain/page_snapshot";
import { group, image, snapshotOf, text } from "./fixtures";

describe("buildSnapshot", () => {
  it("reports unsupported pages", () => {
    expect(buildSnapshot({ type: "unsupported" })).toBeUndefined();
  });

  it("puts group children in page coordinates", () => {
    const s = snapshotOf([
      group(300, 400, 100, 50, [
        text(0, 0, 100, 20, "A"),
        text(20, 30, 80, 20, "B"),
      ]),
    ]);
    expect(s.elements.map((e) => e.key)).toEqual(["1", "1.1", "1.2"]);
    const b = s.byKey.get("1.2");
    expect(b?.bounds).toEqual({ left: 320, top: 430, width: 80, height: 20 });
    expect(b?.parentKey).toBe("1");
    expect(s.byKey.get("1")?.geometry).toBe("group_exact");
  });

  it("applies the group's rotation to its children", () => {
    // A 100x100 group rotated 90° keeps its box; a child at its top-left
    // corner moves to the top-right.
    const s = snapshotOf([
      group(0, 0, 100, 100, [image(0, 0, 10, 10), image(90, 90, 10, 10)], 90),
    ]);
    const b = s.byKey.get("1.1")?.bounds;
    expect(b?.left).toBeCloseTo(90);
    expect(b?.top).toBeCloseTo(0);
  });

  it("fits children that are uniformly scaled relative to the group box", () => {
    const g = group(0, 0, 50, 50, [image(0, 0, 50, 50), image(50, 50, 50, 50)]);
    expect(groupChildTransform(g).note).toBe("group_fitted");
    const s = snapshotOf([g]);
    expect(s.byKey.get("1.2")?.bounds).toEqual({
      left: 25,
      top: 25,
      width: 25,
      height: 25,
    });
  });

  it("keeps children that sit inside a padded group box as reported", () => {
    const g = group(100, 100, 250, 250, [
      image(10, 10, 100, 100),
      text(10, 150, 200, 20, "x"),
    ]);
    expect(groupChildTransform(g).note).toBe("group_exact");
    expect(snapshotOf([g]).byKey.get("1.2")?.bounds).toEqual({
      left: 110,
      top: 250,
      width: 200,
      height: 20,
    });
  });

  it("flags groups whose children can't be fitted", () => {
    const g = group(0, 0, 50, 50, [image(0, 0, 100, 10)]);
    expect(groupChildTransform(g).note).toBe("group_inconsistent");
  });

  it("uses element bounds as the frame of a whiteboard", () => {
    const s = buildSnapshot({
      type: "absolute",
      locked: false,
      elements: [text(10, 20, 30, 40, "x")],
    });
    expect(s?.frame).toEqual({ left: 10, top: 20, width: 30, height: 40 });
  });
});
