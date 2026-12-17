import type { DesignEditing } from "@canva/design";
import { openDesign } from "@canva/design";
import {
  inspectCurrentPage,
  inspectPage,
} from "src/intents/design_editor/inspector/inspect_design";

// Minimal stand-in for the SDK's list type: only the methods the inspector uses.
const list = <T>(items: T[]) => ({
  toArray: () => items,
  count: () => items.length,
  forEach: (cb: (item: T) => void) => items.forEach(cb),
});

const base = {
  locked: false,
  rotation: 0,
  transparency: 0,
};

const textElement = {
  ...base,
  type: "text",
  top: 10,
  left: 20,
  width: 300,
  height: 40,
  text: { readPlaintext: () => "Bananas $1.99/kg" },
};

const imageRect = {
  ...base,
  type: "rect",
  top: 100,
  left: 50,
  width: 200,
  height: 150,
  rotation: 15,
  fill: {
    mediaContainer: { ref: { type: "image" } },
    colorContainer: { ref: undefined },
  },
};

const priceInGroup = {
  ...base,
  type: "text",
  top: 5,
  left: 8,
  width: 80,
  height: 30,
  text: { readPlaintext: () => "$2.49" },
};

const group = {
  ...base,
  type: "group",
  top: 400,
  left: 300,
  width: 120,
  height: 60,
  contents: list([priceInGroup]),
};

const page = {
  type: "absolute",
  locked: false,
  dimensions: { width: 1080, height: 1920 },
  elements: list([textElement, imageRect, group]),
} as unknown as DesignEditing.Page;

describe("inspectPage", () => {
  it("returns a snapshot of every element, including group children", () => {
    const result = inspectPage(page);
    if (result.status !== "ok") throw new Error("expected ok");

    expect(result.dimensions).toEqual({ width: 1080, height: 1920 });
    expect(result.elements.map((e) => e.path)).toEqual(["1", "2", "3", "3.1"]);

    expect(result.elements[0]).toMatchObject({
      type: "text",
      text: "Bananas $1.99/kg",
      pageTop: 10,
      pageLeft: 20,
      width: 300,
      height: 40,
    });
    expect(result.elements[1]).toMatchObject({
      type: "rect",
      fill: "image",
      rotation: 15,
    });
    expect(result.elements[2]).toMatchObject({ type: "group", childCount: 1 });
  });

  it("gives group children both group-relative and page positions", () => {
    const result = inspectPage(page);
    if (result.status !== "ok") throw new Error("expected ok");

    expect(result.elements[3]).toMatchObject({
      depth: 1,
      text: "$2.49",
      top: 5,
      left: 8,
      pageTop: 405,
      pageLeft: 308,
    });
  });

  it("reports unsupported pages", () => {
    const unsupported = { type: "unsupported" } as DesignEditing.Page;
    expect(inspectPage(unsupported)).toEqual({ status: "unsupported_page" });
  });
});

describe("inspectCurrentPage", () => {
  it("reads the current page and never calls sync", async () => {
    const sync = jest.fn();
    jest
      .mocked(openDesign)
      .mockImplementation(async (_options, callback) =>
        callback({ page, sync } as never),
      );

    const result = await inspectCurrentPage();

    expect(openDesign).toHaveBeenCalledWith(
      { type: "current_page" },
      expect.any(Function),
    );
    expect(result.status).toBe("ok");
    expect(sync).not.toHaveBeenCalled();
  });
});
