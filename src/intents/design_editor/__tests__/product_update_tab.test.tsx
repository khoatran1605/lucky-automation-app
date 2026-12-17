import type { DesignEditing } from "@canva/design";
import { openDesign } from "@canva/design";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { MockRichtext } from "src/canva/__tests__/sdk_mock";
import { sdkPage } from "src/canva/__tests__/sdk_mock";
import { findElement } from "src/canva/apply_product_update";
import { cardsTemplate, twoCards } from "src/domain/__tests__/product_fixtures";
import { exportTemplates } from "src/domain/template";
import { App } from "src/intents/design_editor/app";
import { STORAGE_KEY } from "src/storage/template_store";
import { renderInTestProvider } from "src/utils/test_render";

const sync = jest.fn();
let page: DesignEditing.AbsolutePage;

function textAt(key: string): string {
  const el = findElement(page, key);
  if (el?.type !== "text") throw new Error(`no text at ${key}`);
  return (el.text as unknown as MockRichtext).readPlaintext();
}

async function openProduct() {
  renderInTestProvider(<App />);
  fireEvent.click(screen.getByRole("tab", { name: "Update Product" }));
  fireEvent.click(screen.getByRole("button", { name: "Read current page" }));
  await screen.findByText(/Page 1000 × 1000 · 16 elements/);
  // The only saved template is chosen; pick the first product. The UI Kit's
  // Select is named by its value, so find it by position: template, slot.
  const [, slotPicker] = screen.getAllByRole("combobox");
  if (!slotPicker) throw new Error("no slot picker");
  fireEvent.click(slotPicker);
  fireEvent.click(await screen.findByRole("option", { name: /Slot 1/ }));
  await screen.findByRole("heading", { name: "Slot 1" });
}

/** UI Kit buttons mark themselves disabled with aria-disabled. */
function isDisabled(el: HTMLElement): boolean {
  return (
    el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true"
  );
}

function input(name: string): HTMLInputElement {
  return screen.getByRole("textbox", { name }) as HTMLInputElement;
}

describe("Update Product tab", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    window.localStorage.clear();
    window.localStorage.setItem(
      STORAGE_KEY,
      exportTemplates([cardsTemplate()]),
    );
    // One page for the whole test, so writes are visible to later reads.
    page = sdkPage(twoCards()) as DesignEditing.AbsolutePage;
    sync.mockResolvedValue(undefined);
    jest
      .mocked(openDesign)
      .mockImplementation(async (_o, callback) =>
        callback({ page, sync, helpers: {} } as never),
      );
  });

  it("shows the current values of the mapped fields", async () => {
    await openProduct();
    expect(screen.getByText("Template matches this page.")).toBeTruthy();
    expect(input("English name").value).toBe("Navel Orange");
    expect(input("Chinese name").value).toBe("脐橙");
    expect(input("Price").value).toBe("3.99");
    expect(input("Regular price").value).toBe("4.99");
    expect(input("Unit").value).toBe("/lb");
    expect(input("Size").value).toBe("Approx. 2 lb");
    expect(screen.getByText(/In Canva now: “3” \+ “99”/)).toBeTruthy();
    expect(
      screen.getByText("Not mapped in this template: FOR quantity"),
    ).toBeTruthy();
    expect(sync).not.toHaveBeenCalled();
  });

  it("reviews, needs confirmation, then updates only the mapped elements", async () => {
    await openProduct();
    const review = screen.getByRole("button", { name: "Review changes" });
    expect(isDisabled(review)).toBe(true);

    fireEvent.change(input("English name"), {
      target: { value: "Cara Cara Orange" },
    });
    fireEvent.change(input("Price"), { target: { value: "5.49" } });
    fireEvent.click(screen.getByRole("button", { name: "Review changes" }));

    expect(screen.getByText("Review 3 changes")).toBeTruthy();
    expect(screen.getByText("Before: “Navel Orange”")).toBeTruthy();
    expect(screen.getByText("After: “Cara Cara Orange”")).toBeTruthy();
    expect(screen.getByText("Before: “99”")).toBeTruthy();
    expect(screen.getByText("After: “49”")).toBeTruthy();

    const apply = screen.getByRole("button", {
      name: "Apply 3 changes to the design",
    });
    expect(isDisabled(apply)).toBe(true);
    fireEvent.click(apply);
    expect(sync).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("checkbox", { name: "I've checked these changes" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Apply 3 changes to the design" }),
    );

    await screen.findByText(
      "Updated 3 texts in slot 1. To undo, use Undo in Canva.",
    );
    expect(sync).toHaveBeenCalledTimes(1);
    expect(textAt("2")).toBe("Cara Cara Orange");
    expect(textAt("5")).toBe("5");
    expect(textAt("6")).toBe("49");
    expect(textAt("4")).toBe("Reg. $4.99");
    expect(textAt("10")).toBe("Fuji Apple");
    // The page is read again and the editor shows the new values.
    await waitFor(() => expect(input("Price").value).toBe("5.49"));
  });

  it("shows input errors and won't review invalid values", async () => {
    await openProduct();
    fireEvent.change(input("Price"), { target: { value: "5.499" } });
    expect(screen.getByText("Use at most 2 decimal places.")).toBeTruthy();
    fireEvent.change(input("English name"), { target: { value: " " } });
    expect(screen.getByText("Enter a value.")).toBeTruthy();
    expect(
      isDisabled(screen.getByRole("button", { name: "Review changes" })),
    ).toBe(true);
  });

  it("changes nothing if the design changed after the review", async () => {
    await openProduct();
    fireEvent.change(input("Price"), { target: { value: "5.49" } });
    fireEvent.click(screen.getByRole("button", { name: "Review changes" }));
    // Edited in Canva meanwhile.
    const cents = findElement(page, "6");
    if (cents?.type !== "text") throw new Error("fixture");
    cents.text.replaceText({ index: 0, length: 2 }, "89");

    fireEvent.click(
      screen.getByRole("checkbox", { name: "I've checked these changes" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Apply 2 changes to the design" }),
    );
    await screen.findByText(/The design changed after your review/);
    expect(sync).not.toHaveBeenCalled();
    expect(textAt("5")).toBe("3");
    await waitFor(() => expect(input("Price").value).toBe("3.89"));
  });

  it("blocks fields whose element is locked", async () => {
    page = sdkPage(
      twoCards().map((el, i) => (i === 1 ? { ...el, locked: true } : el)),
    ) as DesignEditing.AbsolutePage;
    await openProduct();
    expect(
      screen.getByText("Its element is locked in Canva. Unlock it to update."),
    ).toBeTruthy();
    expect(input("English name").disabled).toBe(true);
    expect(input("Price").disabled).toBe(false);
  });
});
