import { defineMessages } from "react-intl";
import type { MessageDescriptor } from "react-intl";
import type { ExclusionReason, ReviewFlag } from "src/domain/detection";
import type { AssignmentStatus } from "src/domain/mapper_state";
import type { ElementKind } from "src/domain/page_snapshot";
import type { SuggestionReason } from "src/domain/role_suggestion";
import type { FieldRole } from "src/domain/roles";

export const roleMessages: Record<FieldRole, MessageDescriptor> =
  defineMessages({
    productImage: {
      defaultMessage: "Product image",
      description: "Flyer field: the product photo",
    },
    nameEn: {
      defaultMessage: "English name",
      description: "Flyer field: product name in English",
    },
    nameZh: {
      defaultMessage: "Chinese name",
      description: "Flyer field: product name in Chinese",
    },
    size: {
      defaultMessage: "Size",
      description: "Flyer field: package size, e.g. 500g",
    },
    regularPrice: {
      defaultMessage: "Regular price",
      description: "Flyer field: the regular (non-sale) price",
    },
    priceDollar: {
      defaultMessage: "Price dollars",
      description: "Flyer field: the dollar part of the sale price",
    },
    priceCents: {
      defaultMessage: "Price cents",
      description: "Flyer field: the cents part of the sale price",
    },
    forQuantity: {
      defaultMessage: "FOR quantity",
      description: "Flyer field: multi-buy quantity, e.g. '2 FOR'",
    },
    unit: {
      defaultMessage: "Unit",
      description: "Flyer field: price unit, e.g. /lb or each",
    },
    promoBadge: {
      defaultMessage: "Promo badge",
      description: "Flyer field: promotional badge such as SALE",
    },
    locationBadge: {
      defaultMessage: "Location badge",
      description: "Flyer field: badge for one store location only",
    },
  });

export const kindMessages: Record<ElementKind, MessageDescriptor> =
  defineMessages({
    text: { defaultMessage: "Text", description: "Element type: text" },
    rect: {
      defaultMessage: "Rectangle",
      description: "Element type: rectangle (often holds an image)",
    },
    shape: {
      defaultMessage: "Shape",
      description: "Element type: vector shape",
    },
    group: {
      defaultMessage: "Group",
      description: "Element type: group of elements",
    },
    embed: {
      defaultMessage: "Embed",
      description: "Element type: embedded media",
    },
    unsupported: {
      defaultMessage: "Unsupported",
      description: "Element type the Canva API can't read",
    },
  });

export const flagMessages: Record<ReviewFlag, MessageDescriptor> =
  defineMessages({
    partially_inside: {
      defaultMessage: "Partly outside slot",
      description:
        "Review flag: element is only partly inside the product slot",
    },
    straddles_slots: {
      defaultMessage: "Overlaps next slot",
      description: "Review flag: element also overlaps a neighbouring slot",
    },
    overlaps_similar: {
      defaultMessage: "Stacked duplicate",
      description: "Review flag: element sits on top of a similar element",
    },
    geometry_uncertain: {
      defaultMessage: "Group position uncertain",
      description:
        "Review flag: element is in a group whose position couldn't be worked out exactly",
    },
  });

export const exclusionMessages: Record<ExclusionReason, MessageDescriptor> =
  defineMessages({
    shared_background: {
      defaultMessage: "Shared background",
      description:
        "Element excluded from a slot because it's a large shared background",
    },
    spanning_group: {
      defaultMessage: "Group across slots",
      description:
        "Group excluded because it spans several slots; its parts are checked separately",
    },
    mostly_outside: {
      defaultMessage: "Mostly outside",
      description: "Element excluded because it's mostly outside the slot",
    },
  });

export const statusMessages: Record<AssignmentStatus, MessageDescriptor> =
  defineMessages({
    suggested: {
      defaultMessage: "Suggested",
      description: "Mapping status: proposed by the app, not yet confirmed",
    },
    confirmed: {
      defaultMessage: "Confirmed",
      description: "Mapping status: checked by a person",
    },
    review: {
      defaultMessage: "Review",
      description:
        "Mapping status: restored from a template with a weak match; needs checking",
    },
  });

export const reasonMessages: Record<SuggestionReason, MessageDescriptor> =
  defineMessages({
    image_fill: {
      defaultMessage: "has an image",
      description: "Why a field was suggested: the element has an image fill",
    },
    largest_image: {
      defaultMessage: "largest image",
      description: "Why a field was suggested: largest image in the slot",
    },
    split_price_large: {
      defaultMessage: "large number",
      description: "Why a field was suggested: large number of a split price",
    },
    split_price_small: {
      defaultMessage: "small number beside price",
      description:
        "Why a field was suggested: smaller number to the right of the price",
    },
    combined_price: {
      defaultMessage: "price text",
      description: "Why a field was suggested: text looks like a full price",
    },
    regular_label: {
      defaultMessage: "says Reg./Was",
      description: "Why a field was suggested: text contains Reg. or Was",
    },
    strikethrough: {
      defaultMessage: "struck through",
      description: "Why a field was suggested: text is struck through",
    },
    secondary_price: {
      defaultMessage: "second price",
      description: "Why a field was suggested: a second, smaller price",
    },
    for_pattern: {
      defaultMessage: "says FOR",
      description: "Why a field was suggested: text like '2 FOR'",
    },
    unit_pattern: {
      defaultMessage: "unit word",
      description: "Why a field was suggested: text like /lb or each",
    },
    size_pattern: {
      defaultMessage: "size text",
      description: "Why a field was suggested: text like 500g",
    },
    chinese_text: {
      defaultMessage: "Chinese text",
      description: "Why a field was suggested: text is in Chinese",
    },
    english_text: {
      defaultMessage: "English text",
      description: "Why a field was suggested: text is in English",
    },
    largest_text: {
      defaultMessage: "largest text",
      description: "Why a field was suggested: largest text of its kind",
    },
    promo_text: {
      defaultMessage: "promo wording",
      description: "Why a field was suggested: text like SALE or 特价",
    },
    location_keyword: {
      defaultMessage: "location keyword",
      description:
        "Why a field was suggested: text contains a store location keyword",
    },
    repeated_layout: {
      defaultMessage: "same spot as other slots",
      description:
        "Why a field was suggested: in the same position as in other product slots",
    },
  });
