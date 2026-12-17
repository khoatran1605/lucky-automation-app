import type { Box, Quad, Transform } from "./geometry";
import {
  boundsOfPoints,
  compose,
  elementToContainer,
  IDENTITY,
  scale,
  transformedCorners,
  translate,
  unionBox,
} from "./geometry";

/**
 * Element types reported by the Design Editing API
 * (`DesignEditing.AbsoluteElement["type"]`).
 */
export type ElementKind =
  "text" | "rect" | "shape" | "group" | "embed" | "unsupported";

export type FillInfo =
  | { kind: "image"; ref: string }
  | { kind: "video"; ref: string }
  | { kind: "color"; color: string };

export type TextInfo = {
  plaintext: string;
  /** Largest font size used in the element, if Canva reports one. */
  fontSize?: number;
  /** True if any part of the text is bold (fontWeight >= semibold). */
  bold?: boolean;
  /** True if any part of the text is struck through, e.g. a regular price. */
  strikethrough?: boolean;
  /** Colour of the first formatted region, as reported by Canva. */
  color?: string;
};

/**
 * One element as read from Canva, copied into plain data while the Design
 * Editing session was open. `left`/`top` are relative to the container (the
 * page, or the group for group children), exactly as the API reports them.
 */
export type RawElement = {
  kind: ElementKind;
  locked: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
  rotation: number;
  transparency: number;
  text?: TextInfo;
  fills?: FillInfo[];
  url?: string;
  pathCount?: number;
  children?: RawElement[];
};

export type RawPage =
  | {
      type: "absolute";
      id?: string;
      locked: boolean;
      dimensions?: { width: number; height: number };
      elements: RawElement[];
    }
  | { type: "unsupported" };

export type GeometryNote =
  /** Children were mapped onto the group box with translation only. */
  | "group_exact"
  /** Children's union didn't match the group box; a uniform fit was applied. */
  | "group_fitted"
  /** Children's union didn't match the group box and couldn't be fitted. */
  | "group_inconsistent";

/**
 * One element of the page, with its geometry resolved into page coordinates.
 *
 * `key` is only meaningful inside one snapshot. It is built from layer order
 * and is NOT stable across sessions or copied designs; templates must use
 * fingerprints (see fingerprint.ts) instead.
 */
export type PageElement = {
  key: string;
  parentKey?: string;
  childKeys?: string[];
  depth: number;
  kind: ElementKind;
  locked: boolean;
  /** Geometry as reported by the API, relative to the container. */
  local: Box;
  rotation: number;
  transparency: number;
  /** The four corners on the page, clockwise from the element's top-left. */
  corners: Quad;
  /** Axis-aligned bounding box on the page. */
  bounds: Box;
  text?: TextInfo;
  fills?: FillInfo[];
  url?: string;
  pathCount?: number;
  /** Set on groups (and inherited by their children) to explain geometry. */
  geometry?: GeometryNote;
};

export type PageSnapshot = {
  pageId?: string;
  locked: boolean;
  /** Undefined for whiteboards (unbounded pages). */
  dimensions?: { width: number; height: number };
  /** Page box: the page itself, or the elements' bounds for whiteboards. */
  frame: Box;
  /** All elements in layer order (back to front); group children follow their group. */
  elements: PageElement[];
  byKey: ReadonlyMap<string, PageElement>;
};

/** Relative tolerance when comparing children's extent with the group box. */
const FIT_TOLERANCE = 0.02;

/** Bounds of an element inside its container, including its own rotation. */
function localBounds(el: RawElement): Box {
  const t = elementToContainer(el, el.rotation);
  return boundsOfPoints(transformedCorners(el.width, el.height, t));
}

/**
 * Works out how a group's children map into the group's own frame
 * (0..width, 0..height).
 *
 * The API reports child positions relative to the group. If the children
 * fit inside the group box, they are used as reported. If they spill out of
 * it but by a consistent uniform scale, they are fitted onto the group box;
 * otherwise they are left as reported and flagged for review.
 */
export function groupChildTransform(group: RawElement): {
  transform: Transform;
  note: GeometryNote;
} {
  const children = group.children ?? [];
  const union = unionBox(children.map(localBounds));
  if (!union || union.width <= 0 || union.height <= 0) {
    return { transform: IDENTITY, note: "group_exact" };
  }

  const near = (value: number, target: number, size: number) =>
    Math.abs(value - target) <= Math.max(1, size * FIT_TOLERANCE);

  // Children inside the group box: take positions as reported. (A Canva
  // group's box normally hugs its children; a little padding is harmless.)
  const inside =
    union.left >= -Math.max(1, group.width * FIT_TOLERANCE) &&
    union.top >= -Math.max(1, group.height * FIT_TOLERANCE) &&
    near(
      Math.min(union.left + union.width, group.width),
      union.left + union.width,
      group.width,
    ) &&
    near(
      Math.min(union.top + union.height, group.height),
      union.top + union.height,
      group.height,
    );
  if (inside) {
    return { transform: IDENTITY, note: "group_exact" };
  }

  const sx = group.width / union.width;
  const sy = group.height / union.height;
  if (Math.abs(sx - sy) <= FIT_TOLERANCE * Math.max(sx, sy)) {
    const s = (sx + sy) / 2;
    return {
      transform: compose(scale(s), translate(-union.left, -union.top)),
      note: "group_fitted",
    };
  }

  return { transform: IDENTITY, note: "group_inconsistent" };
}

function frameOf(
  page: Extract<RawPage, { type: "absolute" }>,
  elements: PageElement[],
): Box {
  if (page.dimensions) {
    return { left: 0, top: 0, ...page.dimensions };
  }
  return (
    unionBox(elements.map((el) => el.bounds)) ?? {
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
    }
  );
}

/**
 * Turns the raw element tree into a flat list with page-space geometry.
 * Returns undefined for page types the Design Editing API doesn't support.
 */
export function buildSnapshot(page: RawPage): PageSnapshot | undefined {
  if (page.type !== "absolute") {
    return undefined;
  }

  const elements: PageElement[] = [];

  const visit = (
    raw: RawElement,
    key: string,
    depth: number,
    containerToPage: Transform,
    parentKey: string | undefined,
    inheritedNote: GeometryNote | undefined,
  ) => {
    const toPage = compose(
      containerToPage,
      elementToContainer(raw, raw.rotation),
    );
    const corners = transformedCorners(raw.width, raw.height, toPage);

    const element: PageElement = {
      key,
      parentKey,
      depth,
      kind: raw.kind,
      locked: raw.locked,
      local: {
        left: raw.left,
        top: raw.top,
        width: raw.width,
        height: raw.height,
      },
      rotation: raw.rotation,
      transparency: raw.transparency,
      corners,
      bounds: boundsOfPoints(corners),
      text: raw.text,
      fills: raw.fills,
      url: raw.url,
      pathCount: raw.pathCount,
      geometry: inheritedNote,
    };
    elements.push(element);

    if (raw.kind === "group" && raw.children) {
      const { transform, note } = groupChildTransform(raw);
      element.geometry = note;
      element.childKeys = raw.children.map((_, i) => `${key}.${i + 1}`);
      const childToPage = compose(toPage, transform);
      raw.children.forEach((child, i) =>
        visit(child, `${key}.${i + 1}`, depth + 1, childToPage, key, note),
      );
    }
  };

  page.elements.forEach((raw, i) =>
    visit(raw, String(i + 1), 0, IDENTITY, undefined, undefined),
  );

  return {
    pageId: page.id,
    locked: page.locked,
    dimensions: page.dimensions,
    frame: frameOf(page, elements),
    elements,
    byKey: new Map(elements.map((el) => [el.key, el])),
  };
}

/** Counts elements by kind, e.g. for page fingerprints and summaries. */
export function countByKind(elements: readonly PageElement[]) {
  const counts: Partial<Record<ElementKind, number>> = {};
  for (const el of elements) {
    counts[el.kind] = (counts[el.kind] ?? 0) + 1;
  }
  return counts;
}

/** The plain text of an element and of any text inside it (for groups). */
export function textWithin(snapshot: PageSnapshot, el: PageElement): string {
  if (el.text) {
    return el.text.plaintext;
  }
  return (el.childKeys ?? [])
    .map((k) => snapshot.byKey.get(k))
    .filter((c): c is PageElement => c != null)
    .map((c) => textWithin(snapshot, c))
    .filter(Boolean)
    .join(" ");
}
