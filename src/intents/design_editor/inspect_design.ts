import type { DesignEditing } from "@canva/design";
import { openDesign } from "@canva/design";

/**
 * A read-only, plain-object snapshot of one element on the page.
 *
 * Snapshots are copied out of the Design Editing session while it is open,
 * because session objects must not be used after the `openDesign` callback
 * returns.
 */
export type InspectedElement = {
  /** Stable path within this snapshot, e.g. "3" or "3.2" for a group child. */
  path: string;
  /** 0 for top-level elements, 1 for elements inside a group. */
  depth: number;
  type: DesignEditing.AbsoluteElement["type"];
  locked: boolean;
  /** Plain text for `text` elements; undefined for every other type. */
  text?: string;
  /** Position relative to the element's container (the page, or its group). */
  top: number;
  left: number;
  /** Position on the page. For group children this is parent + child offset. */
  pageTop: number;
  pageLeft: number;
  width: number;
  height: number;
  /** Rotation in degrees (-180..180). */
  rotation: number;
  /** Transparency from 0 (opaque) to 1. */
  transparency: number;
  /** Short description of the fill: "image", "video", "#rrggbb" or undefined. */
  fill?: string;
  /** Embed URL, for `embed` elements. */
  url?: string;
  /** Number of vector paths, for `shape` elements. */
  pathCount?: number;
  /** Number of child elements, for `group` elements. */
  childCount?: number;
};

export type PageInspection =
  | {
      status: "ok";
      /** Undefined for pages with unbounded dimensions, such as whiteboards. */
      dimensions?: { width: number; height: number };
      locked: boolean;
      elements: InspectedElement[];
    }
  | {
      /** The Design Editing API only supports "absolute" pages. */
      status: "unsupported_page";
    };

type AnyElement =
  DesignEditing.AbsoluteElement | DesignEditing.GroupContentElement;

type Offset = { top: number; left: number };

function describeFill(fill: DesignEditing.Fill): string | undefined {
  const media = fill.mediaContainer.ref;
  if (media) {
    return media.type;
  }
  const color = fill.colorContainer.ref;
  if (color?.type === "solid") {
    return color.color;
  }
  return undefined;
}

function describeShapeFill(shape: DesignEditing.ShapeElement) {
  const fills = new Set<string>();
  shape.paths.forEach((path) => {
    const media = path.fill.mediaContainer.ref;
    const color = path.fill.colorContainer.ref;
    if (media) {
      fills.add(media.type);
    } else if (color?.type === "solid") {
      fills.add(color.color);
    }
  });
  return fills.size > 0 ? [...fills].join(", ") : undefined;
}

/**
 * Converts a single element into a plain snapshot. Only reads properties;
 * never assigns to them.
 */
export function inspectElement(
  element: AnyElement,
  path: string,
  depth: number,
  parentOffset: Offset,
): InspectedElement {
  const base: InspectedElement = {
    path,
    depth,
    type: element.type,
    locked: element.locked,
    top: element.top,
    left: element.left,
    pageTop: parentOffset.top + element.top,
    pageLeft: parentOffset.left + element.left,
    width: element.width,
    height: element.height,
    rotation: element.rotation,
    transparency: element.transparency,
  };

  switch (element.type) {
    case "text":
      return { ...base, text: element.text.readPlaintext() };
    case "rect":
      return { ...base, fill: describeFill(element.fill) };
    case "shape":
      return {
        ...base,
        fill: describeShapeFill(element),
        pathCount: element.paths.count(),
      };
    case "embed":
      return { ...base, url: element.url };
    case "group":
      return { ...base, childCount: element.contents.count() };
    case "unsupported":
      return base;
    default:
      return base;
  }
}

/**
 * Flattens a page's elements (and the contents of any groups) into an ordered
 * list of snapshots. Order matches the design's layer order, from back to
 * front; group children follow their group.
 */
export function inspectPage(page: DesignEditing.Page): PageInspection {
  if (page.type !== "absolute") {
    return { status: "unsupported_page" };
  }

  const elements: InspectedElement[] = [];
  const pageOrigin: Offset = { top: 0, left: 0 };

  page.elements.toArray().forEach((element, index) => {
    const path = String(index + 1);
    elements.push(inspectElement(element, path, 0, pageOrigin));

    if (element.type === "group") {
      const groupOffset: Offset = { top: element.top, left: element.left };
      element.contents.toArray().forEach((child, childIndex) => {
        elements.push(
          inspectElement(child, `${path}.${childIndex + 1}`, 1, groupOffset),
        );
      });
    }
  });

  return {
    status: "ok",
    dimensions: page.dimensions
      ? { width: page.dimensions.width, height: page.dimensions.height }
      : undefined,
    locked: page.locked,
    elements,
  };
}

/**
 * Opens a Design Editing session for the current page and returns a snapshot
 * of its elements.
 *
 * This is read-only: it never calls `session.sync()`, so Canva discards the
 * session without applying anything to the design.
 */
export async function inspectCurrentPage(): Promise<PageInspection> {
  let result: PageInspection | undefined;

  await openDesign({ type: "current_page" }, async (session) => {
    result = inspectPage(session.page);
  });

  if (!result) {
    throw new Error("The design could not be read.");
  }
  return result;
}
