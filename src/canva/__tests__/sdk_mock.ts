import type { DesignEditing, TextRegion } from "@canva/design";
import type { RawElement } from "src/domain/page_snapshot";

type Formatting = NonNullable<TextRegion["formatting"]>;
type Bounds = { index: number; length: number };

function sameFormatting(a: Formatting, b: Formatting): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(
    (k) => a[k as keyof Formatting] === b[k as keyof Formatting],
  );
}

/**
 * A minimal stand-in for Canva's RichtextRange: text with per-character
 * formatting. Like Canva, `replaceText` without formatting gives the new
 * characters the formatting of the first character replaced (or of the
 * character before, for an insertion). With `inheritFormatting: false` it
 * gives them none, to test what the app does when formatting isn't kept.
 */
export class MockRichtext {
  private chars: { ch: string; f: Formatting }[];
  inheritFormatting = true;
  readonly calls: string[] = [];

  constructor(regions: TextRegion[]) {
    this.chars = regions.flatMap((r) =>
      [...r.text].flatMap((ch) =>
        // keep UTF-16 indexes: one entry per code unit
        ch.split("").map((u) => ({ ch: u, f: { ...(r.formatting ?? {}) } })),
      ),
    );
  }

  readPlaintext(): string {
    return this.chars.map((c) => c.ch).join("");
  }

  readTextRegions(): TextRegion[] {
    const out: TextRegion[] = [];
    for (const c of this.chars) {
      const last = out[out.length - 1];
      if (last && sameFormatting(last.formatting ?? {}, c.f)) {
        last.text += c.ch;
      } else {
        out.push({ text: c.ch, formatting: { ...c.f } });
      }
    }
    return out;
  }

  replaceText(bounds: Bounds, characters: string, formatting?: Formatting) {
    this.calls.push(`replace ${bounds.index},${bounds.length} "${characters}"`);
    const inherited = this.inheritFormatting
      ? (this.chars[bounds.index] ?? this.chars[bounds.index - 1])?.f
      : undefined;
    const f = { ...(inherited ?? {}), ...(formatting ?? {}) };
    this.chars.splice(
      bounds.index,
      bounds.length,
      ...characters.split("").map((ch) => ({ ch, f: { ...f } })),
    );
    return { bounds: { index: bounds.index, length: characters.length } };
  }

  formatText(bounds: Bounds, formatting: Formatting) {
    this.calls.push(`formatText ${bounds.index},${bounds.length}`);
    for (const c of this.chars.slice(
      bounds.index,
      bounds.index + bounds.length,
    ))
      Object.assign(c.f, formatting);
  }

  formatParagraph(_bounds: Bounds, formatting: Formatting) {
    this.calls.push("formatParagraph");
    for (const c of this.chars) Object.assign(c.f, formatting);
  }

  appendText(characters: string, formatting?: Formatting) {
    const index = this.chars.length;
    return this.replaceText({ index, length: 0 }, characters, formatting);
  }
}

type MockTextInfo = NonNullable<RawElement["text"]> & {
  regions?: TextRegion[];
};

/**
 * Gives a text fixture several formatting regions (e.g. a big "3" and a
 * small ".99"). Only the SDK mock reads them.
 */
export function withRegions(el: RawElement, regions: TextRegion[]): RawElement {
  const text: MockTextInfo = {
    ...(el.text ?? { plaintext: "" }),
    plaintext: regions.map((r) => r.text).join(""),
    regions,
  };
  return { ...el, text };
}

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
        text: new MockRichtext(
          (t as MockTextInfo).regions ?? [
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
        ),
      };
    }
    case "rect":
      return { ...base, fill: fill(el.fills) };
    case "group": {
      // Built once, so writes persist for the life of the page, as in a session.
      const children = (el.children ?? []).map(sdkElement);
      return { ...base, contents: { toArray: () => children } };
    }
    default:
      return base;
  }
}

export function sdkPage(
  elements: RawElement[],
  width = 1000,
  height = 1000,
): DesignEditing.Page {
  const built = elements.map(sdkElement);
  return {
    type: "absolute",
    id: "page-1",
    locked: false,
    dimensions: { width, height },
    background: undefined,
    elements: { toArray: () => built },
  } as unknown as DesignEditing.Page;
}
