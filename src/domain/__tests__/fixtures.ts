import type { RawElement, RawPage, TextInfo } from "src/domain/page_snapshot";
import { buildSnapshot } from "src/domain/page_snapshot";

const base = { locked: false, rotation: 0, transparency: 0 };

export function text(
  left: number,
  top: number,
  width: number,
  height: number,
  plaintext: string,
  extra: Partial<TextInfo> = {},
): RawElement {
  return {
    ...base,
    kind: "text",
    left,
    top,
    width,
    height,
    text: { plaintext, ...extra },
  };
}

export function image(
  left: number,
  top: number,
  width: number,
  height: number,
  ref = "img",
): RawElement {
  return {
    ...base,
    kind: "rect",
    left,
    top,
    width,
    height,
    fills: [{ kind: "image", ref }],
  };
}

export function colorRect(
  left: number,
  top: number,
  width: number,
  height: number,
  color = "#ff0000",
): RawElement {
  return {
    ...base,
    kind: "rect",
    left,
    top,
    width,
    height,
    fills: [{ kind: "color", color }],
  };
}

export function group(
  left: number,
  top: number,
  width: number,
  height: number,
  children: RawElement[],
  rotation = 0,
): RawElement {
  return {
    ...base,
    kind: "group",
    left,
    top,
    width,
    height,
    rotation,
    children,
  };
}

export function page(
  elements: RawElement[],
  width = 1000,
  height = 1000,
): RawPage {
  return {
    type: "absolute",
    id: "page1",
    locked: false,
    dimensions: { width, height },
    elements,
  };
}

export function snapshotOf(
  elements: RawElement[],
  width = 1000,
  height = 1000,
) {
  const s = buildSnapshot(page(elements, width, height));
  if (!s) throw new Error("unsupported page");
  return s;
}

/**
 * One product card laid out like a Lucky Supermarket flyer slot, 250x250,
 * with its top-left corner at (x, y).
 */
export function productCard(
  x: number,
  y: number,
  names = { en: "Fuji Apple", zh: "富士苹果" },
): RawElement[] {
  return [
    image(x + 10, y + 10, 130, 130, `img-${x}-${y}`),
    text(x + 10, y + 150, 230, 24, names.en, { fontSize: 22, bold: true }),
    text(x + 10, y + 176, 230, 20, names.zh, { fontSize: 18 }),
    text(x + 10, y + 198, 80, 14, "Reg. $4.99", { fontSize: 12 }),
    text(x + 150, y + 20, 50, 70, "3", { fontSize: 64 }),
    text(x + 200, y + 22, 34, 30, "99", { fontSize: 28 }),
    text(x + 200, y + 58, 34, 20, "/lb", { fontSize: 16 }),
    text(x + 160, y + 100, 80, 16, "Approx. 2 lb", { fontSize: 12 }),
  ];
}

/** The same elements on a page `factor` times larger. */
export function scaled(elements: RawElement[], factor: number): RawElement[] {
  return elements.map((el) => ({
    ...el,
    left: el.left * factor,
    top: el.top * factor,
    width: el.width * factor,
    height: el.height * factor,
    children: el.children && scaled(el.children, factor),
  }));
}
