import { selection } from "@canva/design";
import { useEffect, useState } from "react";

export type CanvaSelection = {
  /** Plain text of selected text elements. */
  texts: string[];
  /** Image refs of selected images. */
  imageRefs: string[];
};

const EMPTY: CanvaSelection = { texts: [], imageRefs: [] };

/**
 * Tracks what the user has selected in the Canva editor, so the mapper can
 * point to the matching element. Uses the selection API's "plaintext" and
 * "image" scopes, which only read content.
 */
export function useCanvaSelection(enabled: boolean): CanvaSelection {
  const [texts, setTexts] = useState<string[]>([]);
  const [imageRefs, setImageRefs] = useState<string[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const disposers: (() => void)[] = [];
    try {
      disposers.push(
        selection.registerOnChange({
          scope: "plaintext",
          onChange: async (event) => {
            if (event.count === 0) return setTexts([]);
            try {
              const draft = await event.read();
              setTexts(draft.contents.map((c) => c.text));
            } catch {
              setTexts([]);
            }
          },
        }),
        selection.registerOnChange({
          scope: "image",
          onChange: async (event) => {
            if (event.count === 0) return setImageRefs([]);
            try {
              const draft = await event.read();
              setImageRefs(draft.contents.map((c) => c.ref));
            } catch {
              setImageRefs([]);
            }
          },
        }),
      );
    } catch {
      // Selection isn't available in this context; the mapper works without it.
    }
    return () => {
      for (const dispose of disposers) {
        if (typeof dispose === "function") dispose();
      }
      setTexts([]);
      setImageRefs([]);
    };
  }, [enabled]);

  return texts.length || imageRefs.length ? { texts, imageRefs } : EMPTY;
}
