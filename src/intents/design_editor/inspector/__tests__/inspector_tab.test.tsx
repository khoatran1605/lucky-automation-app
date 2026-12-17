import { openDesign } from "@canva/design";
import type { DesignEditing } from "@canva/design";
import { fireEvent, screen } from "@testing-library/react";
import { InspectorTab as App } from "src/intents/design_editor/inspector/inspector_tab";
import { renderInTestProvider } from "src/utils/test_render";

const page = {
  type: "absolute",
  locked: false,
  dimensions: { width: 1080, height: 1080 },
  elements: {
    toArray: () => [
      {
        type: "text",
        locked: false,
        top: 12,
        left: 34,
        width: 500,
        height: 60,
        rotation: 0,
        transparency: 0,
        text: { readPlaintext: () => "Weekly Specials" },
      },
    ],
  },
} as unknown as DesignEditing.Page;

describe("InspectorTab", () => {
  beforeEach(() => jest.resetAllMocks());

  it("lists elements after clicking Inspect", async () => {
    jest
      .mocked(openDesign)
      .mockImplementation(async (_options, callback) =>
        callback({ page, sync: jest.fn() } as never),
      );

    renderInTestProvider(<App />);
    fireEvent.click(
      screen.getByRole("button", { name: "Inspect current page" }),
    );

    expect(await screen.findByText("1 element found")).toBeTruthy();
    expect(screen.getByText("Text: “Weekly Specials”")).toBeTruthy();
    expect(screen.getByText("Position: x 34, y 12")).toBeTruthy();
    expect(screen.getByText("Size: 500 × 60")).toBeTruthy();
  });

  it("shows an error when the design cannot be read", async () => {
    jest.mocked(openDesign).mockRejectedValue(new Error("boom"));

    renderInTestProvider(<App />);
    fireEvent.click(
      screen.getByRole("button", { name: "Inspect current page" }),
    );

    expect(
      await screen.findByText("Could not read the page: boom"),
    ).toBeTruthy();
  });
});
