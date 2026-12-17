import {
  centsPart,
  dollarsPart,
  formatPrice,
  hasDecimalPrice,
  parsePriceInput,
  parseQuantityInput,
  readCents,
  readDollars,
  readPriceFromText,
  readQuantity,
  rewriteCentsText,
  rewriteDollarsText,
  rewritePriceText,
  rewriteQuantityText,
} from "src/domain/price_format";

describe("parsePriceInput", () => {
  it.each([
    ["3.99", 399],
    ["$3.99", 399],
    [" $ 3.99 ", 399],
    ["3", 300],
    ["3.", 300],
    ["3.5", 350],
    [".99", 99],
    ["0.79", 79],
    ["79¢", 79],
    ["1234.50", 123450],
  ])("reads %j as %i cents", (input, cents) => {
    expect(parsePriceInput(input)).toEqual({ ok: true, value: cents });
  });

  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["abc", "invalid"],
    ["$", "invalid"],
    ["3.99.1", "invalid"],
    ["-3", "invalid"],
    ["3,99", "invalid"],
    ["3.999", "too_many_decimals"],
    ["10000", "too_large"],
    ["99999999", "too_large"],
  ])("rejects %j (%s)", (input, error) => {
    expect(parsePriceInput(input)).toEqual({ ok: false, error });
  });

  it("uses whole cents, with no floating point drift", () => {
    expect(parsePriceInput("0.29")).toEqual({ ok: true, value: 29 });
    expect(parsePriceInput("4.35")).toEqual({ ok: true, value: 435 });
  });
});

describe("formatting", () => {
  it("splits and formats cents", () => {
    expect(formatPrice(399)).toBe("3.99");
    expect(formatPrice(5)).toBe("0.05");
    expect(dollarsPart(1205)).toBe("12");
    expect(centsPart(1205)).toBe("05");
  });
});

describe("prices inside existing text", () => {
  it.each([
    ["Reg. $4.99", 499],
    ["$3.99/lb", 399],
    ["3.99", 399],
    ["Reg. $4", 400],
    ["79¢", 79],
    ["2/$5", 500],
    ["2 FOR $5.00", 500],
  ])("reads %j", (text, cents) => {
    expect(readPriceFromText(text)).toBe(cents);
  });

  it("can't tell which number is the price in '2 for 5'", () => {
    expect(readPriceFromText("2 for 5")).toBeUndefined();
    expect(readPriceFromText("Reg.")).toBeUndefined();
  });

  it.each([
    ["Reg. $4.99", 549, "Reg. $5.49"],
    ["Reg. $4.99", 1000, "Reg. $10.00"],
    ["$3.99/lb", 249, "$2.49/lb"],
    ["Reg. $4", 500, "Reg. $5"],
    ["Reg. $4", 450, "Reg. $4.50"],
    ["79¢", 49, "49¢"],
    ["79¢", 129, "$1.29"],
    ["2 FOR $5.00", 600, "2 FOR $6.00"],
  ])("rewrites %j with %i cents as %j", (text, cents, expected) => {
    expect(rewritePriceText(text, cents)).toBe(expected);
  });

  it("knows when a text holds a full price", () => {
    expect(hasDecimalPrice("$3.99")).toBe(true);
    expect(hasDecimalPrice("3")).toBe(false);
    expect(hasDecimalPrice("$3")).toBe(false);
  });

  it("rewrites split dollars and cents, keeping signs around them", () => {
    expect(readDollars("$3")).toBe(3);
    expect(readCents(".99")).toBe(99);
    expect(readCents("99¢")).toBe(99);
    expect(readCents("999")).toBeUndefined();
    expect(rewriteDollarsText("3", 1249)).toBe("12");
    expect(rewriteDollarsText("$3", 549)).toBe("$5");
    expect(rewriteCentsText("99", 505)).toBe("05");
    expect(rewriteCentsText(".99", 549)).toBe(".49");
    expect(rewriteCentsText("99¢", 549)).toBe("49¢");
    expect(rewriteDollarsText("$", 549)).toBeUndefined();
  });
});

describe("FOR quantity", () => {
  it("parses whole numbers from 1 to 99", () => {
    expect(parseQuantityInput("3")).toEqual({ ok: true, value: 3 });
    expect(parseQuantityInput(" 12 ")).toEqual({ ok: true, value: 12 });
    expect(parseQuantityInput("0")).toEqual({ ok: false, error: "invalid" });
    expect(parseQuantityInput("1.5")).toEqual({ ok: false, error: "invalid" });
    expect(parseQuantityInput("100")).toEqual({ ok: false, error: "invalid" });
    expect(parseQuantityInput("")).toEqual({ ok: false, error: "empty" });
  });

  it("rewrites the number and keeps the wording", () => {
    expect(readQuantity("2 FOR")).toBe(2);
    expect(rewriteQuantityText("2 FOR", 3)).toBe("3 FOR");
    expect(rewriteQuantityText("2/", 10)).toBe("10/");
    expect(rewriteQuantityText("FOR", 3)).toBeUndefined();
  });
});
