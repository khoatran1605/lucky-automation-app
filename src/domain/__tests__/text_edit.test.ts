import {
  applyEdits,
  finalBounds,
  orderForApply,
  planTextEdits,
  splitAtRegions,
  tokenize,
} from "src/domain/text_edit";

describe("planTextEdits", () => {
  it("replaces only the numbers that changed in a price", () => {
    expect(planTextEdits("$4.99", "$5.49")).toEqual([
      { index: 1, length: 1, text: "5" },
      { index: 3, length: 2, text: "49" },
    ]);
  });

  it("keeps unchanged words", () => {
    expect(planTextEdits("Fuji Apple", "Gala Apple")).toEqual([
      { index: 0, length: 4, text: "Gala" },
    ]);
    expect(planTextEdits("Reg. $4.99", "Reg. $10.99")).toEqual([
      { index: 6, length: 1, text: "10" },
    ]);
  });

  it("handles Chinese characters one by one", () => {
    expect(planTextEdits("富士苹果", "嘎啦苹果")).toEqual([
      { index: 0, length: 2, text: "嘎啦" },
    ]);
  });

  it("widens insertions and deletions so every write covers existing text", () => {
    // Insertion: takes the formatting of the word before it.
    expect(planTextEdits("Navel Orange", "Navel Orange Juice")).toEqual([
      { index: 6, length: 6, text: "Orange Juice" },
    ]);
    // Deletion: merges with the text after it.
    expect(planTextEdits("x y z", "x z")).toEqual([
      { index: 2, length: 3, text: "z" },
    ]);
  });

  it("returns nothing when the text is unchanged", () => {
    expect(planTextEdits("Fuji Apple", "Fuji Apple")).toEqual([]);
  });

  it.each([
    ["Navel\nOrange", "Navel\nOranges"],
    ["Approx. 2 lb", "Approx. 2.5 lb"],
    ["Hello", "Bye"],
    ["abc", "abc def ghi"],
    ["Navel Orange", "Orange"],
    ["2 FOR", "3 FOR"],
    ["Fresh 新鲜 Fruit", "Fresh 冷冻 Fish"],
    ["a".repeat(600), `${"a".repeat(300)}b${"a".repeat(299)}`],
  ])("turns %j into %j with non-empty writes", (before, after) => {
    const edits = planTextEdits(before, after);
    expect(applyEdits(before, edits)).toBe(after);
    for (const e of edits) {
      expect(e.length).toBeGreaterThan(0);
      expect(e.text.length).toBeGreaterThan(0);
    }
  });
});

describe("splitAtRegions", () => {
  it("splits a same-length write at formatting boundaries", () => {
    // A big "4" and a small ".99", fully replaced.
    const edits = [{ index: 0, length: 4, text: "5.49" }];
    expect(splitAtRegions(edits, [1, 3])).toEqual([
      { index: 0, length: 1, text: "5" },
      { index: 1, length: 3, text: ".49" },
    ]);
  });

  it("leaves writes that change length or stay in one region", () => {
    const grow = [{ index: 0, length: 1, text: "10" }];
    expect(splitAtRegions(grow, [1, 3])).toEqual(grow);
    const inside = [{ index: 1, length: 2, text: "49" }];
    expect(splitAtRegions(inside, [1, 3])).toEqual(inside);
  });
});

describe("applying in order", () => {
  it("applies the last edit first and reports where new text lands", () => {
    const edits = planTextEdits("Reg. $4.99 ea", "Reg. $10.49 ea");
    expect(orderForApply(edits).map((e) => e.index)).toEqual(
      [...edits.map((e) => e.index)].sort((a, b) => b - a),
    );
    const after = applyEdits("Reg. $4.99 ea", edits);
    for (const [i, b] of finalBounds(edits).entries()) {
      expect(after.slice(b.index, b.index + b.length)).toBe(edits[i]?.text);
    }
  });

  it("tokenizes words, numbers, CJK and symbols", () => {
    expect(tokenize("Fuji 富士 $4.99/lb")).toEqual([
      "Fuji",
      " ",
      "富",
      "士",
      " ",
      "$",
      "4",
      ".",
      "99",
      "/",
      "lb",
    ]);
  });
});
