import {
  apply,
  boundsOfPoints,
  clampBox,
  compose,
  elementToContainer,
  fromRelative,
  iou,
  rotateAbout,
  toRelative,
  transformedCorners,
  translate,
} from "src/domain/geometry";

describe("geometry", () => {
  it("rotates clockwise on screen around a pivot", () => {
    const p = apply(rotateAbout({ x: 0, y: 0 }, 90), { x: 10, y: 0 });
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(10, 6);
  });

  it("composes transforms inner-first", () => {
    const t = compose(translate(100, 0), rotateAbout({ x: 0, y: 0 }, 90));
    const p = apply(t, { x: 10, y: 0 });
    expect(p.x).toBeCloseTo(100, 6);
    expect(p.y).toBeCloseTo(10, 6);
  });

  it("gives the bounds of a rotated element", () => {
    const t = elementToContainer(
      { left: 0, top: 0, width: 100, height: 20 },
      90,
    );
    const b = boundsOfPoints(transformedCorners(100, 20, t));
    expect(b.left).toBeCloseTo(40, 6);
    expect(b.top).toBeCloseTo(-40, 6);
    expect(b.width).toBeCloseTo(20, 6);
    expect(b.height).toBeCloseTo(100, 6);
  });

  it("converts to and from slot-relative coordinates", () => {
    const frame = { left: 100, top: 200, width: 50, height: 100 };
    const box = { left: 110, top: 250, width: 25, height: 10 };
    const rel = toRelative(box, frame);
    expect(rel).toEqual({ left: 0.2, top: 0.5, width: 0.5, height: 0.1 });
    expect(fromRelative(rel, frame)).toEqual(box);
  });

  it("computes IoU and clamps boxes", () => {
    expect(
      iou(
        { left: 0, top: 0, width: 10, height: 10 },
        { left: 5, top: 0, width: 10, height: 10 },
      ),
    ).toBeCloseTo(1 / 3);
    expect(
      clampBox(
        { left: -5, top: 95, width: 20, height: 20 },
        { left: 0, top: 0, width: 100, height: 100 },
      ),
    ).toEqual({ left: 0, top: 80, width: 20, height: 20 });
  });
});
