import type { DesignEditing } from "@canva/design";
import { openDesign } from "@canva/design";
import type {
  FillInfo,
  PageSnapshot,
  RawElement,
  RawPage,
  TextInfo,
} from "src/domain/page_snapshot";
import { buildSnapshot } from "src/domain/page_snapshot";

type SdkElement =
  DesignEditing.AbsoluteElement | DesignEditing.GroupContentElement;

const BOLD_WEIGHTS = new Set(["semibold", "bold", "ultrabold", "heavy"]);

function readText(range: DesignEditing.TextElement["text"]): TextInfo {
  const regions = range.readTextRegions();
  let fontSize: number | undefined;
  let bold = false;
  let strikethrough = false;
  let color: string | undefined;
  for (const region of regions) {
    const f = region.formatting;
    if (!f) continue;
    if (f.fontSize != null) fontSize = Math.max(fontSize ?? 0, f.fontSize);
    if (f.fontWeight && BOLD_WEIGHTS.has(f.fontWeight)) bold = true;
    if (f.strikethrough === "strikethrough") strikethrough = true;
    color ??= f.color;
  }
  return {
    plaintext: range.readPlaintext(),
    fontSize,
    bold,
    strikethrough,
    color,
  };
}

function readFill(fill: {
  mediaContainer: { ref: DesignEditing.MediaFill | undefined };
  colorContainer: { ref: DesignEditing.ColorFill | undefined };
}): FillInfo | undefined {
  const media = fill.mediaContainer.ref;
  if (media?.type === "image") return { kind: "image", ref: media.imageRef };
  if (media?.type === "video") return { kind: "video", ref: media.videoRef };
  const color = fill.colorContainer.ref;
  if (color?.type === "solid") return { kind: "color", color: color.color };
  return undefined;
}

/** Copies one SDK element into plain data. Reads properties only. */
export function toRawElement(el: SdkElement): RawElement {
  const base: RawElement = {
    kind: el.type,
    locked: el.locked,
    left: el.left,
    top: el.top,
    width: el.width,
    height: el.height,
    rotation: el.rotation,
    transparency: el.transparency,
  };
  switch (el.type) {
    case "text":
      return { ...base, text: readText(el.text) };
    case "rect": {
      const fill = readFill(el.fill);
      return { ...base, fills: fill ? [fill] : [] };
    }
    case "shape": {
      const fills: FillInfo[] = [];
      el.paths.forEach((path) => {
        const fill = readFill(path.fill);
        if (fill) fills.push(fill);
      });
      return { ...base, fills, pathCount: el.paths.count() };
    }
    case "embed":
      return { ...base, url: el.url };
    case "group":
      return { ...base, children: el.contents.toArray().map(toRawElement) };
    case "unsupported":
      return base;
    default:
      return base;
  }
}

export function toRawPage(page: DesignEditing.Page): RawPage {
  if (page.type !== "absolute") return { type: "unsupported" };
  return {
    type: "absolute",
    id: page.id,
    locked: page.locked,
    dimensions: page.dimensions
      ? { width: page.dimensions.width, height: page.dimensions.height }
      : undefined,
    elements: page.elements.toArray().map(toRawElement),
  };
}

export type ReadPageResult =
  { status: "ok"; snapshot: PageSnapshot } | { status: "unsupported_page" };

/**
 * Reads the current page into a snapshot. Read-only: `session.sync()` is
 * never called, so Canva discards the session without changing the design.
 */
export async function readCurrentPage(): Promise<ReadPageResult> {
  let raw: RawPage | undefined;
  await openDesign({ type: "current_page" }, async (session) => {
    raw = toRawPage(session.page);
  });
  if (!raw) throw new Error("The design could not be read.");
  const snapshot = buildSnapshot(raw);
  return snapshot ? { status: "ok", snapshot } : { status: "unsupported_page" };
}
