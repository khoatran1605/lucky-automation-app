/**
 * Plain 2D geometry used by the page model, grid and detection code.
 *
 * Coordinates follow Canva's convention: origin at the top-left of the page,
 * x grows to the right, y grows downwards, rotations are in degrees and
 * clockwise on screen.
 */

export type Point = { x: number; y: number };

export type Box = { left: number; top: number; width: number; height: number };

export type Quad = readonly [Point, Point, Point, Point];

/** Affine transform: x' = a*x + c*y + e, y' = b*x + d*y + f. */
export type Transform = {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

export const IDENTITY: Transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export const right = (box: Box) => box.left + box.width;
export const bottom = (box: Box) => box.top + box.height;
export const area = (box: Box) =>
  Math.max(0, box.width) * Math.max(0, box.height);
export const center = (box: Box): Point => ({
  x: box.left + box.width / 2,
  y: box.top + box.height / 2,
});

export function intersection(a: Box, b: Box): Box | undefined {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const r = Math.min(right(a), right(b));
  const btm = Math.min(bottom(a), bottom(b));
  if (r <= left || btm <= top) {
    return undefined;
  }
  return { left, top, width: r - left, height: btm - top };
}

export function intersectionArea(a: Box, b: Box): number {
  const box = intersection(a, b);
  return box ? area(box) : 0;
}

/** Intersection over union, 0..1. */
export function iou(a: Box, b: Box): number {
  const inter = intersectionArea(a, b);
  const uni = area(a) + area(b) - inter;
  return uni > 0 ? inter / uni : 0;
}

export function unionBox(boxes: readonly Box[]): Box | undefined {
  if (boxes.length === 0) {
    return undefined;
  }
  let left = Infinity;
  let top = Infinity;
  let r = -Infinity;
  let btm = -Infinity;
  for (const box of boxes) {
    left = Math.min(left, box.left);
    top = Math.min(top, box.top);
    r = Math.max(r, right(box));
    btm = Math.max(btm, bottom(box));
  }
  return { left, top, width: r - left, height: btm - top };
}

export function containsPoint(box: Box, p: Point): boolean {
  return (
    p.x >= box.left && p.x <= right(box) && p.y >= box.top && p.y <= bottom(box)
  );
}

/** Box from two corner points, in any order. */
export function boxFromPoints(p1: Point, p2: Point): Box {
  return {
    left: Math.min(p1.x, p2.x),
    top: Math.min(p1.y, p2.y),
    width: Math.abs(p2.x - p1.x),
    height: Math.abs(p2.y - p1.y),
  };
}

export function boundsOfPoints(points: readonly Point[]): Box {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return boxFromPoints(
    { x: Math.min(...xs), y: Math.min(...ys) },
    { x: Math.max(...xs), y: Math.max(...ys) },
  );
}

/** Keeps `box` inside `container`, shrinking it if it is larger. */
export function clampBox(box: Box, container: Box): Box {
  const width = Math.min(box.width, container.width);
  const height = Math.min(box.height, container.height);
  const left = Math.min(
    Math.max(box.left, container.left),
    right(container) - width,
  );
  const top = Math.min(
    Math.max(box.top, container.top),
    bottom(container) - height,
  );
  return { left, top, width, height };
}

export function roundBox(box: Box, decimals = 2): Box {
  const f = 10 ** decimals;
  const r = (n: number) => Math.round(n * f) / f;
  return {
    left: r(box.left),
    top: r(box.top),
    width: r(box.width),
    height: r(box.height),
  };
}

/** Expresses `box` in coordinates normalised to `frame` (0..1 inside it). */
export function toRelative(box: Box, frame: Box): Box {
  const w = frame.width || 1;
  const h = frame.height || 1;
  return {
    left: (box.left - frame.left) / w,
    top: (box.top - frame.top) / h,
    width: box.width / w,
    height: box.height / h,
  };
}

/** Inverse of `toRelative`. */
export function fromRelative(rel: Box, frame: Box): Box {
  return {
    left: frame.left + rel.left * frame.width,
    top: frame.top + rel.top * frame.height,
    width: rel.width * frame.width,
    height: rel.height * frame.height,
  };
}

export function distance(p1: Point, p2: Point): number {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y);
}

// ---------------------------------------------------------------------------
// Affine transforms
// ---------------------------------------------------------------------------

export function translate(x: number, y: number): Transform {
  return { a: 1, b: 0, c: 0, d: 1, e: x, f: y };
}

export function scale(s: number): Transform {
  return { a: s, b: 0, c: 0, d: s, e: 0, f: 0 };
}

/** Clockwise (on screen) rotation of `degrees` around `pivot`. */
export function rotateAbout(pivot: Point, degrees: number): Transform {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    a: cos,
    b: sin,
    c: -sin,
    d: cos,
    e: pivot.x - cos * pivot.x + sin * pivot.y,
    f: pivot.y - sin * pivot.x - cos * pivot.y,
  };
}

/** Returns the transform that applies `inner` first, then `outer`. */
export function compose(outer: Transform, inner: Transform): Transform {
  return {
    a: outer.a * inner.a + outer.c * inner.b,
    b: outer.b * inner.a + outer.d * inner.b,
    c: outer.a * inner.c + outer.c * inner.d,
    d: outer.b * inner.c + outer.d * inner.d,
    e: outer.a * inner.e + outer.c * inner.f + outer.e,
    f: outer.b * inner.e + outer.d * inner.f + outer.f,
  };
}

export function apply(t: Transform, p: Point): Point {
  return { x: t.a * p.x + t.c * p.y + t.e, y: t.b * p.x + t.d * p.y + t.f };
}

/**
 * Transform from an element's own frame (0..width, 0..height) to its
 * container: rotate around the element's centre, then move to (left, top).
 */
export function elementToContainer(box: Box, rotation: number): Transform {
  const local = rotateAbout({ x: box.width / 2, y: box.height / 2 }, rotation);
  return compose(translate(box.left, box.top), local);
}

/** Corners of a box after applying `t` (clockwise from the top-left). */
export function transformedCorners(
  width: number,
  height: number,
  t: Transform,
): Quad {
  return [
    apply(t, { x: 0, y: 0 }),
    apply(t, { x: width, y: 0 }),
    apply(t, { x: width, y: height }),
    apply(t, { x: 0, y: height }),
  ];
}
