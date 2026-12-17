import type { DesignEditing } from "@canva/design";
import type { RawElement } from "src/domain/page_snapshot";

/** Builds an object shaped like a Design Editing API element from a fixture. */
export function sdkElement(el: RawElement): unknown {
  const base = {
    type: el.kind,
    locked: el.locked,
    left: el.left,
    top: el.top,
    width: el.width,
    height: el.height,
    rotation: el.rotation,
    transparency: el.transparency,
  };
  const fill = (f: RawElement["fills"]) => {
    const first = f?.[0];
    return {
      mediaContainer: {
        ref:
          first?.kind === "image"
            ? { type: "image", imageRef: first.ref, flipX: false, flipY: false }
            : undefined,
      },
      colorContainer: {
        ref:
          first?.kind === "color"
            ? { type: "solid", color: first.color }
            : undefined,
      },
    };
  };
  switch (el.kind) {
    case "text": {
      const t = el.text ?? { plaintext: "" };
      return {
        ...base,
        text: {
          readPlaintext: () => t.plaintext,
          readTextRegions: () => [
            {
              text: t.plaintext,
              formatting: {
                fontSize: t.fontSize,
                fontWeight: t.bold ? "bold" : "normal",
                strikethrough: t.strikethrough ? "strikethrough" : "none",
                color: t.color,
              },
            },
          ],
        },
      };
    }
    case "rect":
      return { ...base, fill: fill(el.fills) };
    case "group":
      return {
        ...base,
        contents: { toArray: () => (el.children ?? []).map(sdkElement) },
      };
    default:
      return base;
  }
}

export function sdkPage(
  elements: RawElement[],
  width = 1000,
  height = 1000,
): DesignEditing.Page {
  return {
    type: "absolute",
    id: "page-1",
    locked: false,
    dimensions: { width, height },
    background: undefined,
    elements: { toArray: () => elements.map(sdkElement) },
  } as unknown as DesignEditing.Page;
}
