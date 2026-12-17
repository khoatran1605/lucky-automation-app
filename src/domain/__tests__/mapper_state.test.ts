import { initialMapperState, mapperReducer } from "src/domain/mapper_state";
import type { MapperState } from "src/domain/mapper_state";

const withRegion = (): MapperState =>
  mapperReducer(initialMapperState, {
    type: "addRegion",
    box: { left: 0, top: 0, width: 200, height: 200 },
  });

describe("mapperReducer", () => {
  it("adds regions with sequential ids", () => {
    const s = mapperReducer(withRegion(), {
      type: "addRegion",
      box: { left: 0, top: 0, width: 10, height: 10 },
    });
    expect(s.regions.map((r) => r.id)).toEqual(["r1", "r2"]);
  });

  it("lets an element fill only one field per slot", () => {
    let s = mapperReducer(withRegion(), {
      type: "assign",
      slotId: "r1:0-0",
      role: "nameEn",
      elementKey: "3",
    });
    s = mapperReducer(s, {
      type: "assign",
      slotId: "r1:0-0",
      role: "nameZh",
      elementKey: "3",
    });
    expect(s.assignments["r1:0-0"]).toEqual({
      nameZh: { elementKey: "3", status: "confirmed" },
    });
  });

  it("never lets suggestions replace confirmed fields", () => {
    let s = mapperReducer(withRegion(), {
      type: "assign",
      slotId: "r1:0-0",
      role: "nameEn",
      elementKey: "3",
    });
    s = mapperReducer(s, {
      type: "applySuggestions",
      suggestions: {
        "r1:0-0": [
          {
            role: "nameEn",
            elementKey: "4",
            confidence: 0.9,
            reasons: [],
            ambiguous: false,
          },
          {
            role: "nameZh",
            elementKey: "3",
            confidence: 0.9,
            reasons: [],
            ambiguous: false,
          },
          {
            role: "size",
            elementKey: "5",
            confidence: 0.8,
            reasons: ["size_pattern"],
            ambiguous: false,
          },
        ],
      },
    });
    expect(s.assignments["r1:0-0"]).toEqual({
      nameEn: { elementKey: "3", status: "confirmed" },
      size: {
        elementKey: "5",
        status: "suggested",
        confidence: 0.8,
        reasons: ["size_pattern"],
        ambiguous: false,
      },
    });
  });

  it("drops mappings of slots removed by changing rows or columns", () => {
    let s = mapperReducer(withRegion(), {
      type: "assign",
      slotId: "r1:1-1",
      role: "nameEn",
      elementKey: "3",
    });
    s = mapperReducer(s, {
      type: "assign",
      slotId: "r1:0-0",
      role: "nameEn",
      elementKey: "1",
    });
    s = mapperReducer(s, {
      type: "updateRegion",
      regionId: "r1",
      patch: { rows: 1 },
    });
    expect(Object.keys(s.assignments)).toEqual(["r1:0-0"]);
  });

  it("disables, adjusts and resets slots", () => {
    let s = mapperReducer(withRegion(), {
      type: "setSlotDisabled",
      slotId: "r1:0-1",
      disabled: true,
    });
    s = mapperReducer(s, {
      type: "setSlotBox",
      slotId: "r1:0-1",
      box: { left: 1, top: 2, width: 3, height: 4 },
    });
    expect(s.regions[0]?.slotOverrides["0-1"]).toEqual({
      disabled: true,
      box: { left: 1, top: 2, width: 3, height: 4 },
    });
    s = mapperReducer(s, { type: "resetSlot", slotId: "r1:0-1" });
    s = mapperReducer(s, {
      type: "setSlotDisabled",
      slotId: "r1:0-1",
      disabled: false,
    });
    expect(s.regions[0]?.slotOverrides).toEqual({});
  });

  it("removes a region and its mappings", () => {
    let s = mapperReducer(withRegion(), {
      type: "assign",
      slotId: "r1:0-0",
      role: "nameEn",
      elementKey: "1",
    });
    s = mapperReducer(s, { type: "removeRegion", regionId: "r1" });
    expect(s.regions).toEqual([]);
    expect(s.assignments).toEqual({});
  });
});
