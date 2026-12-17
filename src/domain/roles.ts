import type { ElementKind } from "./page_snapshot";

/**
 * Product fields an element can be mapped to.
 *
 * `content` says what a future update step will write:
 * - "image": replace the image fill (e.g. matched by SKU)
 * - "text": replace the plain text, keeping formatting
 * - "visibility": show or hide the element (conditional badges)
 */
export const FIELD_ROLES = [
  { id: "productImage", content: "image", accepts: ["rect", "shape", "group"] },
  { id: "nameEn", content: "text", accepts: ["text"] },
  { id: "nameZh", content: "text", accepts: ["text"] },
  { id: "size", content: "text", accepts: ["text"] },
  { id: "regularPrice", content: "text", accepts: ["text"] },
  { id: "priceDollar", content: "text", accepts: ["text"] },
  { id: "priceCents", content: "text", accepts: ["text"] },
  { id: "forQuantity", content: "text", accepts: ["text"] },
  { id: "unit", content: "text", accepts: ["text"] },
  {
    id: "promoBadge",
    content: "visibility",
    accepts: ["text", "group", "shape", "rect"],
  },
  {
    id: "locationBadge",
    content: "visibility",
    accepts: ["text", "group", "shape", "rect"],
  },
] as const satisfies readonly {
  id: string;
  content: "image" | "text" | "visibility";
  accepts: readonly ElementKind[];
}[];

export type FieldRole = (typeof FIELD_ROLES)[number]["id"];

export const FIELD_ROLE_IDS: readonly FieldRole[] = FIELD_ROLES.map(
  (r) => r.id,
);

export function roleAccepts(role: FieldRole, kind: ElementKind): boolean {
  const def = FIELD_ROLES.find((r) => r.id === role);
  return def != null && (def.accepts as readonly ElementKind[]).includes(kind);
}

export function isFieldRole(value: unknown): value is FieldRole {
  return (
    typeof value === "string" &&
    (FIELD_ROLE_IDS as readonly string[]).includes(value)
  );
}
