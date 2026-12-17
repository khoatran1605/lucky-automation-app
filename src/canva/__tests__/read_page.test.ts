import { openDesign } from "@canva/design";
import { readCurrentPage, toRawPage } from "src/canva/read_page";
import {
  group,
  image,
  page,
  productCard,
  text,
} from "src/domain/__tests__/fixtures";
import { sdkPage } from "./sdk_mock";

describe("read_page", () => {
  it("copies SDK elements into plain data, including formatting and groups", () => {
    const elements = [
      ...productCard(0, 0),
      group(300, 300, 100, 50, [
        image(0, 0, 50, 50, "ref-a"),
        text(50, 0, 50, 20, "SALE", { fontSize: 20 }),
      ]),
    ];
    const raw = toRawPage(sdkPage(elements));
    const expected = page(elements);
    if (raw.type !== "absolute" || expected.type !== "absolute")
      throw new Error("unsupported");
    expect(raw.elements).toHaveLength(expected.elements.length);
    expect(raw.elements[1]?.text).toEqual({
      plaintext: "Fuji Apple",
      fontSize: 22,
      bold: true,
      strikethrough: false,
      color: undefined,
    });
    expect(raw.elements[0]?.fills).toEqual([{ kind: "image", ref: "img-0-0" }]);
    expect(raw.elements[8]?.children?.[1]?.text?.plaintext).toBe("SALE");
  });

  it("reads the current page without syncing", async () => {
    const sync = jest.fn();
    jest
      .mocked(openDesign)
      .mockImplementation(async (_o, callback) =>
        callback({ page: sdkPage(productCard(0, 0)), sync } as never),
      );
    const result = await readCurrentPage();
    expect(result.status).toBe("ok");
    expect(sync).not.toHaveBeenCalled();
  });

  it("reports unsupported pages", async () => {
    jest
      .mocked(openDesign)
      .mockImplementation(async (_o, callback) =>
        callback({ page: { type: "unsupported" }, sync: jest.fn() } as never),
      );
    expect(await readCurrentPage()).toEqual({ status: "unsupported_page" });
  });
});
