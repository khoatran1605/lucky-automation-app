import { classifyText, isPromoText } from "src/domain/text_patterns";

describe("classifyText", () => {
  it.each([
    ["3", "dollars"],
    ["$12", "dollars"],
    ["99", "cents"],
    ["$3.99", "price"],
    ["3.99/lb", "price"],
    ["79¢", "price"],
    ["Reg. $4.99", "regular"],
    ["原价 $4.99", "regular"],
    ["2 FOR", "for"],
    ["2/$5", "for"],
    ["/lb", "unit"],
    ["ea", "unit"],
    ["/磅", "unit"],
    ["500g", "size"],
    ["12 x 355ml", "size"],
    ["SALE", "promo"],
    ["特价", "promo"],
    ["NEW", "promo"],
    ["New Zealand Kiwi", "english"],
    ["Free Range Eggs", "english"],
    ["富士苹果", "chinese"],
    ["Fuji Apple", "english"],
  ])("%s is %s", (input, expected) => {
    expect(classifyText(input)).toBe(expected);
  });

  it("only treats short text as a promo badge", () => {
    expect(isPromoText("SPECIAL")).toBe(true);
    expect(isPromoText("Specially selected premium beef cuts")).toBe(false);
  });
});
