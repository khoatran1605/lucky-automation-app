import type { MapperState } from "src/domain/mapper_state";
import { initialMapperState, mapperReducer } from "src/domain/mapper_state";
import type { RawElement } from "src/domain/page_snapshot";
import type { FieldRole } from "src/domain/roles";
import type { FlyerTemplate } from "src/domain/template";
import { createTemplate } from "src/domain/template_mapping";
import { productCard, snapshotOf } from "./fixtures";

/**
 * Two product cards side by side (slots r1:0-0 and r1:0-1). Each card's
 * elements, in order: image, English name, Chinese name, "Reg. $4.99",
 * dollars "3", cents "99", unit "/lb", size "Approx. 2 lb".
 */
export function twoCards(): RawElement[] {
  return [
    ...productCard(0, 0, { en: "Navel Orange", zh: "脐橙" }),
    ...productCard(250, 0, { en: "Fuji Apple", zh: "富士苹果" }),
  ];
}

const CARD_ROLES: [FieldRole, number][] = [
  ["productImage", 1],
  ["nameEn", 2],
  ["nameZh", 3],
  ["regularPrice", 4],
  ["priceDollar", 5],
  ["priceCents", 6],
  ["unit", 7],
  ["size", 8],
];

/** Mapper state with every field of both cards mapped and confirmed. */
export function confirmedState(
  roles: [FieldRole, number][] = CARD_ROLES,
): MapperState {
  let state = mapperReducer(initialMapperState, {
    type: "addRegion",
    box: { left: 0, top: 0, width: 500, height: 250 },
    rows: 1,
    columns: 2,
  });
  for (const [slot, offset] of [
    ["r1:0-0", 0],
    ["r1:0-1", 8],
  ] as const) {
    for (const [role, n] of roles) {
      state = mapperReducer(state, {
        type: "assign",
        slotId: slot,
        role,
        elementKey: String(n + offset),
      });
    }
  }
  return state;
}

/** A saved template made from `twoCards()` with all fields confirmed. */
export function cardsTemplate(
  state: MapperState = confirmedState(),
  elements: RawElement[] = twoCards(),
): FlyerTemplate {
  return createTemplate(
    { name: "Food sampling", store: "Calgary", variant: "Christmas" },
    state,
    snapshotOf(elements),
    new Date("2026-12-01T00:00:00Z"),
  );
}
