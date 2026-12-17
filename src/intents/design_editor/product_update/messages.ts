import { defineMessages } from "react-intl";
import type { MessageDescriptor } from "react-intl";
import type { NotAppliedReason } from "src/canva/apply_product_update";
import type {
  EditableField,
  FieldError,
  PageProblem,
  TargetProblem,
  TargetWarning,
} from "src/domain/product_update";

export const fieldMessages: Record<EditableField, MessageDescriptor> =
  defineMessages({
    nameEn: {
      defaultMessage: "English name",
      description: "Product editor field: product name in English",
    },
    nameZh: {
      defaultMessage: "Chinese name",
      description: "Product editor field: product name in Chinese",
    },
    size: {
      defaultMessage: "Size",
      description: "Product editor field: package size, e.g. 500g",
    },
    price: {
      defaultMessage: "Price",
      description:
        "Product editor field: the sale price, written to the dollars and cents elements",
    },
    regularPrice: {
      defaultMessage: "Regular price",
      description: "Product editor field: the regular (non-sale) price",
    },
    forQuantity: {
      defaultMessage: "FOR quantity",
      description:
        "Product editor field: the quantity in deals like '2 FOR $5'",
    },
    unit: {
      defaultMessage: "Unit",
      description: "Product editor field: the price unit, e.g. /lb or each",
    },
  });

export const problemMessages: Record<TargetProblem, MessageDescriptor> =
  defineMessages({
    not_mapped: {
      defaultMessage: "Not mapped in this template.",
      description: "Why a product field can't be edited",
    },
    not_confirmed: {
      defaultMessage:
        "The mapping is only a suggestion. Confirm it in Grid Mapper and update the template.",
      description: "Why a product field can't be edited",
    },
    missing: {
      defaultMessage:
        "Its element wasn't found on this page. Check the slot in Grid Mapper.",
      description: "Why a product field can't be edited",
    },
    weak_match: {
      defaultMessage:
        "Only a weak match was found. Check the slot in Grid Mapper and update the template.",
      description: "Why a product field can't be edited",
    },
    ambiguous: {
      defaultMessage:
        "More than one element matches. Remove the duplicate or remap the field.",
      description: "Why a product field can't be edited",
    },
    locked: {
      defaultMessage: "Its element is locked in Canva. Unlock it to update.",
      description: "Why a product field can't be edited",
    },
    not_text: {
      defaultMessage: "It's mapped to an element that isn't text.",
      description: "Why a product field can't be edited",
    },
    empty_text: {
      defaultMessage: "Its text element is empty.",
      description: "Why a product field can't be edited",
    },
    shared: {
      defaultMessage: "Its element is mapped to another field too.",
      description: "Why a product field can't be edited",
    },
  });

export const pageProblemMessages: Record<PageProblem, MessageDescriptor> =
  defineMessages({
    no_page_template: {
      defaultMessage: "This template has no page mapping.",
      description: "Why a product can't be updated",
    },
    page_locked: {
      defaultMessage: "This page is locked. Unlock it in Canva to update.",
      description: "Why a product can't be updated",
    },
    template_invalid: {
      defaultMessage:
        "This template doesn't fit this page, so updates are blocked. Check it in the Templates tab.",
      description: "Why a product can't be updated",
    },
    slot_not_found: {
      defaultMessage: "This slot isn't in the template on this page.",
      description: "Why a product can't be updated",
    },
  });

export const warningMessages: Record<TargetWarning, MessageDescriptor> =
  defineMessages({
    partially_inside: {
      defaultMessage: "partly outside the slot",
      description: "Note on a product field's element",
    },
    straddles_slots: {
      defaultMessage: "crosses into another slot",
      description: "Note on a product field's element",
    },
    geometry_uncertain: {
      defaultMessage: "position inside its group is uncertain",
      description: "Note on a product field's element",
    },
  });

export const errorMessages: Record<FieldError, MessageDescriptor> =
  defineMessages({
    blocked: {
      defaultMessage: "This field can't be updated.",
      description: "Product editor input error",
    },
    empty: {
      defaultMessage: "Enter a value.",
      description: "Product editor input error",
    },
    too_long: {
      defaultMessage: "Too long. Use 200 characters or fewer.",
      description: "Product editor input error",
    },
    invalid: {
      defaultMessage: "Enter a price like 3.99.",
      description: "Product editor input error",
    },
    too_many_decimals: {
      defaultMessage: "Use at most 2 decimal places.",
      description: "Product editor input error",
    },
    too_large: {
      defaultMessage: "That price is too high.",
      description: "Product editor input error",
    },
    invalid_quantity: {
      defaultMessage: "Enter a whole number from 1 to 99.",
      description: "Product editor input error",
    },
    cents_not_mapped: {
      defaultMessage:
        "No cents element is mapped, so only whole-dollar prices can be written.",
      description: "Product editor input error",
    },
    no_number: {
      defaultMessage: "The mapped text has no number to replace.",
      description: "Product editor input error",
    },
  });

export const notAppliedMessages: Record<NotAppliedReason, MessageDescriptor> =
  defineMessages({
    element_not_found: {
      defaultMessage: "its element could not be found",
      description: "Why an update was not applied",
    },
    element_locked: {
      defaultMessage: "its element is locked",
      description: "Why an update was not applied",
    },
    text_changed: {
      defaultMessage: "its text changed in Canva after your review",
      description: "Why an update was not applied",
    },
    text_mismatch: {
      defaultMessage: "the new text didn't read back as expected",
      description: "Why an update was not applied",
    },
    formatting_changed: {
      defaultMessage: "Canva couldn't keep its original formatting",
      description: "Why an update was not applied",
    },
  });
