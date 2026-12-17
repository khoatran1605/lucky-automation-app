import { openDesign } from "@canva/design";
import { act, fireEvent, screen } from "@testing-library/react";
import { App } from "src/intents/design_editor/app";
import { renderInTestProvider } from "src/utils/test_render";
import { sdkPage } from "src/canva/__tests__/sdk_mock";
import { productCard, text } from "src/domain/__tests__/fixtures";

// jsdom has no PointerEvent; browsers do. A MouseEvent carries what the
// miniature reads (button, clientX/Y).
if (typeof window.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  window.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

const sync = jest.fn();
const PAGE = 1000;

function mockPage() {
  jest.mocked(openDesign).mockImplementation(async (_o, callback) =>
    callback({
      page: sdkPage(
        [
          text(0, 0, 1000, 80, "LUCKY SUPERMARKET"),
          ...productCard(0, 100),
          ...productCard(250, 100),
        ],
        PAGE,
        PAGE,
      ),
      sync,
    } as never),
  );
}

/** The miniature is drawn at 500 px wide, so 1 screen px = 2 page px. */
function stubLayout() {
  jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 500,
    height: 500,
    right: 500,
    bottom: 500,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
}

async function openMapperAndRead() {
  renderInTestProvider(<App />);
  fireEvent.click(screen.getByRole("tab", { name: "Grid Mapper" }));
  fireEvent.click(screen.getByRole("button", { name: "Read current page" }));
  await screen.findByText(/Page 1000 × 1000 · 17 elements/);
}

function drawRegion(from: [number, number], to: [number, number]) {
  const svg = screen.getByRole("application", {
    name: "Miniature of the current page",
  });
  fireEvent.pointerDown(svg, {
    button: 0,
    clientX: from[0],
    clientY: from[1],
    pointerId: 1,
  });
  fireEvent.pointerMove(svg, { clientX: to[0], clientY: to[1], pointerId: 1 });
  fireEvent.pointerUp(svg, {
    button: 0,
    clientX: to[0],
    clientY: to[1],
    pointerId: 1,
  });
}

describe("App", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    window.localStorage.clear();
    mockPage();
    stubLayout();
  });

  it("keeps the inspector as the first tab", () => {
    renderInTestProvider(<App />);
    expect(
      screen.getByRole("button", { name: "Inspect current page" }),
    ).toBeTruthy();
    for (const name of ["Inspector", "Grid Mapper", "Templates"]) {
      expect(screen.getByRole("tab", { name })).toBeTruthy();
    }
  });

  it("draws a region, splits it into slots and suggests fields without changing the design", async () => {
    await openMapperAndRead();
    // Products occupy page (0,100)–(500,350) → screen (0,50)–(250,175).
    drawRegion([0, 50], [250, 175]);
    expect(
      await screen.findByRole("heading", { name: "Region 1" }),
    ).toBeTruthy();
    expect(screen.getByText(/1 region · 4 slots/)).toBeTruthy();

    // A 2x2 grid doesn't fit one row of products: make it 1 row x 2 columns.
    const rows = screen.getByLabelText("Rows");
    fireEvent.change(rows, { target: { value: "1" } });
    fireEvent.blur(rows);
    await screen.findByText(/1 region · 2 slots/);

    fireEvent.click(screen.getByRole("radio", { name: "Fields" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Suggest fields for all slots" }),
    );
    await screen.findByText(/16 mapped fields/);

    // Selecting slot 1 lists its detected elements; the header text is outside.
    drawClickAt(60, 60);
    expect(await screen.findByText("Detected elements (8)")).toBeTruthy();
    expect(screen.queryByText(/LUCKY SUPERMARKET/)).toBeNull();
    expect(sync).not.toHaveBeenCalled();
  });

  it("saves a template, then loads and validates it", async () => {
    await openMapperAndRead();
    drawRegion([0, 50], [250, 175]);
    await screen.findByRole("heading", { name: "Region 1" });

    fireEvent.click(screen.getByRole("tab", { name: "Templates" }));
    fireEvent.change(screen.getByLabelText("Template name"), {
      target: { value: "Weekly p1" },
    });
    fireEvent.change(screen.getByLabelText("Store"), {
      target: { value: "Calgary" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save as new template" }),
    );
    await screen.findByText("Template saved.");
    expect(screen.getByText("Saved templates (1)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Load and check" }));
    expect(await screen.findByText("Template matches this page.")).toBeTruthy();
    expect(window.localStorage.getItem("lucky-flyer:templates:v1")).toContain(
      "Weekly p1",
    );
  });

  it("rejects an invalid import without changing saved templates", async () => {
    renderInTestProvider(<App />);
    fireEvent.click(screen.getByRole("tab", { name: "Templates" }));
    fireEvent.change(screen.getByLabelText("Or paste JSON"), {
      target: { value: '{"hello": 1}' },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(await screen.findByText("Nothing was imported:")).toBeTruthy();
    expect(screen.getByText("Saved templates (0)")).toBeTruthy();
  });
});

function drawClickAt(x: number, y: number) {
  const svg = screen.getByRole("application", {
    name: "Miniature of the current page",
  });
  act(() => {
    fireEvent.pointerDown(svg, {
      button: 0,
      clientX: x,
      clientY: y,
      pointerId: 1,
    });
    fireEvent.pointerUp(svg, {
      button: 0,
      clientX: x,
      clientY: y,
      pointerId: 1,
    });
  });
}
