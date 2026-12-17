import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormField,
  MultilineInput,
  Rows,
  Select,
  Text,
  TextInput,
  Title,
} from "@canva/app-ui-kit";
import { useEffect, useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import type { IntlShape } from "react-intl";
import type { ApplyRequest, ApplyResult } from "src/canva/apply_product_update";
import { applyProductUpdate } from "src/canva/apply_product_update";
import type { PageSnapshot } from "src/domain/page_snapshot";
import type {
  EditableField,
  FieldAvailability,
  ProductInputs,
  SlotResolution,
  UpdatePlan,
} from "src/domain/product_update";
import {
  currentValues,
  EDITABLE_FIELDS,
  fieldAvailability,
  planProductUpdate,
  resolveProductSlot,
  ROLES_FOR_FIELD,
  updatableSlots,
} from "src/domain/product_update";
import type { FlyerTemplate } from "src/domain/template";
import { roleMessages } from "../messages";
import { PageStatus } from "../workspace/page_status";
import type { FlyerWorkspace } from "../workspace/use_flyer_workspace";
import {
  errorMessages,
  fieldMessages,
  notAppliedMessages,
  pageProblemMessages,
  problemMessages,
  warningMessages,
} from "./messages";

type Apply = (request: ApplyRequest) => Promise<ApplyResult>;

/** A different number for every snapshot, so the editor resets on re-read. */
const snapshotIds = new WeakMap<PageSnapshot, number>();
let nextSnapshotId = 1;
function snapshotId(snapshot: PageSnapshot | undefined): number {
  if (!snapshot) return 0;
  let id = snapshotIds.get(snapshot);
  if (id == null) {
    id = nextSnapshotId++;
    snapshotIds.set(snapshot, id);
  }
  return id;
}

export const ProductUpdateTab = ({
  ws,
  apply = applyProductUpdate,
}: {
  ws: FlyerWorkspace;
  /** Injected in tests; defaults to the Canva writer. */
  apply?: Apply;
}) => {
  const intl = useIntl();
  const [chosenTemplateId, setTemplateId] = useState<string | undefined>();
  const [slotId, setSlotId] = useState<string | undefined>();
  const [result, setResult] = useState<
    { result: ApplyResult; slotNumber?: number } | undefined
  >();

  const templateId =
    chosenTemplateId ?? ws.active?.id ?? ws.templates[0]?.id ?? undefined;
  const template = ws.templates.find((t) => t.id === templateId);
  const slots = useMemo(
    () => (template ? updatableSlots(template) : []),
    [template],
  );
  const snapshot = ws.page.status === "ready" ? ws.page.snapshot : undefined;
  const slot = slots.find((s) => s.slotId === slotId);

  useEffect(() => {
    if (slotId && !slot) setSlotId(undefined);
  }, [slotId, slot]);

  const resolution = useMemo(
    () =>
      template && snapshot && slot
        ? resolveProductSlot(template, snapshot, slot.slotId)
        : undefined,
    [template, snapshot, slot],
  );

  return (
    <div>
      <Rows spacing="2u">
        <Text size="small" tone="tertiary">
          <FormattedMessage
            defaultMessage="Change one product's text on the page. Only the elements mapped and confirmed in the template are changed, and only after you review the changes and confirm."
            description="Introduction to the product update tab"
          />
        </Text>
        <PageStatus ws={ws} />

        {ws.templates.length === 0 ? (
          <Alert tone="info">
            {intl.formatMessage({
              defaultMessage:
                "No saved templates yet. Map the products in Grid Mapper and save a template in the Templates tab first.",
              description: "Shown when there are no templates to update from",
            })}
          </Alert>
        ) : (
          <>
            <FormField
              label={intl.formatMessage({
                defaultMessage: "Template",
                description: "Label for the template picker",
              })}
              value={templateId ?? ""}
              control={(p) => (
                <Select<string>
                  {...p}
                  stretch
                  value={templateId ?? ""}
                  options={ws.templates.map((t) => ({
                    value: t.id,
                    label: templateLabel(intl, t),
                  }))}
                  onChange={(id) => {
                    setTemplateId(id);
                    setSlotId(undefined);
                    setResult(undefined);
                  }}
                />
              )}
            />
            <FormField
              label={intl.formatMessage({
                defaultMessage: "Product slot",
                description: "Label for the product slot picker",
              })}
              value={slotId ?? ""}
              control={(p) => (
                <Select<string>
                  {...p}
                  stretch
                  value={slotId ?? ""}
                  placeholder={intl.formatMessage({
                    defaultMessage: "Choose a product",
                    description: "Placeholder for the product slot picker",
                  })}
                  options={slots.map((s) => ({
                    value: s.slotId,
                    label: intl.formatMessage(
                      {
                        defaultMessage:
                          "Slot {number}{sample, select, none {} other { – {sample}}}",
                        description:
                          "A product slot in the picker, with the product name saved in the template",
                      },
                      {
                        number: s.number ?? "?",
                        sample: s.sample?.replace(/\s+/g, " ") ?? "none",
                      },
                    ),
                  }))}
                  onChange={(id) => {
                    setSlotId(id);
                    setResult(undefined);
                  }}
                />
              )}
            />
            {template && slots.length === 0 && (
              <Alert tone="warn">
                {intl.formatMessage({
                  defaultMessage:
                    "This template has no slots with mapped text fields.",
                  description: "Shown when a template has nothing to update",
                })}
              </Alert>
            )}
          </>
        )}

        {result && (
          <ResultAlert
            result={result.result}
            slotNumber={result.slotNumber}
            onDismiss={() => setResult(undefined)}
          />
        )}

        {slot && !snapshot && ws.page.status !== "loading" && (
          <Alert tone="info">
            {intl.formatMessage({
              defaultMessage:
                "Read the current page to see this product's values.",
              description:
                "Shown when a slot is chosen before the page is read",
            })}
          </Alert>
        )}

        {template && resolution && (
          <ProductEditor
            // Start again from the page's values whenever any input changes.
            key={`${template.id}|${template.updatedAt}|${resolution.slotId}|${snapshotId(snapshot)}`}
            template={template}
            resolution={resolution}
            apply={apply}
            onResult={(r) => {
              setResult({ result: r, slotNumber: resolution.slotNumber });
              // Read the page again: after a change it shows the new values;
              // after a refusal it shows what is on the page now.
              void ws.readPage();
            }}
          />
        )}
      </Rows>
    </div>
  );
};

function templateLabel(intl: IntlShape, t: FlyerTemplate): string {
  return intl.formatMessage(
    {
      defaultMessage:
        "{store, select, none {} other {{store} · }}{name}{variant, select, none {} other { ({variant})}}",
      description: "A saved template in the picker: store · name (variant)",
    },
    {
      store: t.store.trim() || "none",
      name: t.name,
      variant: t.variant.trim() || "none",
    },
  );
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

const ProductEditor = ({
  template,
  resolution,
  apply,
  onResult,
}: {
  template: FlyerTemplate;
  resolution: SlotResolution;
  apply: Apply;
  onResult: (result: ApplyResult) => void;
}) => {
  const intl = useIntl();
  const initial = useMemo(() => currentValues(resolution), [resolution]);
  const [inputs, setInputs] = useState<ProductInputs>(initial);
  const [reviewed, setReviewed] = useState<UpdatePlan | undefined>();
  const [confirmed, setConfirmed] = useState(false);
  const [applying, setApplying] = useState(false);

  const plan = useMemo(
    () => planProductUpdate(resolution, inputs),
    [resolution, inputs],
  );
  const availability = useMemo(
    () =>
      Object.fromEntries(
        EDITABLE_FIELDS.map((f) => [f, fieldAvailability(resolution, f)]),
      ) as Record<EditableField, FieldAvailability>,
    [resolution],
  );
  const notMapped = EDITABLE_FIELDS.filter(
    (f) => availability[f].state === "not_mapped",
  );

  const setInput = (field: EditableField, value: string) => {
    setInputs((prev) => ({ ...prev, [field]: value }));
    setReviewed(undefined);
    setConfirmed(false);
  };

  const run = async () => {
    if (!reviewed || !confirmed) return;
    setApplying(true);
    try {
      onResult(
        await apply({ template, slotId: resolution.slotId, inputs, reviewed }),
      );
    } catch (e) {
      onResult({
        status: "error",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setApplying(false);
    }
  };

  return (
    <Rows spacing="2u">
      <Title size="small">
        {intl.formatMessage(
          {
            defaultMessage: "Slot {number}",
            description: "Heading of the product editor",
          },
          { number: resolution.slotNumber ?? "?" },
        )}
      </Title>
      <ValidationSummary resolution={resolution} />

      {EDITABLE_FIELDS.filter(
        (f) => availability[f].state !== "not_mapped",
      ).map((field) => (
        <FieldEditor
          key={field}
          field={field}
          availability={availability[field]}
          resolution={resolution}
          value={inputs[field] ?? ""}
          error={plan.errors[field]}
          disabled={applying}
          onChange={(v) => setInput(field, v)}
        />
      ))}

      {notMapped.length > 0 && (
        <Text size="small" tone="tertiary">
          {intl.formatMessage(
            {
              defaultMessage: "Not mapped in this template: {fields}",
              description: "Lists product fields the template doesn't map",
            },
            {
              fields: intl.formatList(
                notMapped.map((f) => intl.formatMessage(fieldMessages[f])),
              ),
            },
          )}
        </Text>
      )}

      {!reviewed ? (
        <Rows spacing="1u">
          <Button
            variant="primary"
            stretch
            disabled={!plan.canApply}
            onClick={() => {
              setReviewed(plan);
              setConfirmed(false);
            }}
          >
            {intl.formatMessage({
              defaultMessage: "Review changes",
              description: "Button that shows the changes before applying",
            })}
          </Button>
          {plan.changes.length === 0 && (
            <Text size="small" tone="tertiary">
              {intl.formatMessage({
                defaultMessage: "Change a value above to update this product.",
                description: "Shown when no product value has changed",
              })}
            </Text>
          )}
        </Rows>
      ) : (
        <ReviewPanel
          plan={reviewed}
          confirmed={confirmed}
          applying={applying}
          onConfirm={setConfirmed}
          onApply={() => void run()}
          onBack={() => setReviewed(undefined)}
        />
      )}
    </Rows>
  );
};

const ValidationSummary = ({ resolution }: { resolution: SlotResolution }) => {
  const intl = useIntl();
  const { report } = resolution;
  return (
    <Rows spacing="1u">
      {resolution.pageProblems.map((p) => (
        <Alert key={p} tone="critical">
          {intl.formatMessage(pageProblemMessages[p])}
        </Alert>
      ))}
      {resolution.pageProblems.length === 0 &&
        (report.status === "valid" ? (
          <Alert tone="positive">
            {intl.formatMessage({
              defaultMessage: "Template matches this page.",
              description: "Product editor: template validation passed",
            })}
          </Alert>
        ) : (
          <Alert tone="warn">
            {intl.formatMessage(
              {
                defaultMessage:
                  "The template needs review on this page ({count, plural, one {# issue} other {# issues}}). Fields below that can't be found safely are blocked.",
                description: "Product editor: template validation warnings",
              },
              { count: report.issues.length },
            )}
          </Alert>
        ))}
      {resolution.pageIdChanged && (
        <Text size="small" tone="tertiary">
          {intl.formatMessage({
            defaultMessage:
              "This isn't the page the template was saved on (for example, a copy). Fields were found by their appearance and position.",
            description: "Product editor: page id differs from the template",
          })}
        </Text>
      )}
    </Rows>
  );
};

function blockedText(
  intl: IntlShape,
  a: Extract<FieldAvailability, { state: "blocked" }>,
): string {
  const r = a.reason;
  switch (r.type) {
    case "page":
      return intl.formatMessage({
        defaultMessage: "Blocked: see the message above.",
        description: "Why a product field can't be edited",
      });
    case "dollars_not_mapped":
      return intl.formatMessage({
        defaultMessage:
          "Cents are mapped but dollars aren't. Map the dollars element in Grid Mapper.",
        description: "Why the price can't be edited",
      });
    case "unreadable":
      return intl.formatMessage(
        {
          defaultMessage:
            "{role}: no number found in the mapped text, so it can't be updated.",
          description: "Why a product field can't be edited",
        },
        { role: intl.formatMessage(roleMessages[r.role]) },
      );
    default:
      return ROLES_FOR_FIELD.price.includes(r.role)
        ? intl.formatMessage(
            {
              defaultMessage: "{role}: {problem}",
              description: "Price part and why it can't be edited",
            },
            {
              role: intl.formatMessage(roleMessages[r.role]),
              problem: intl.formatMessage(problemMessages[r.problem]),
            },
          )
        : intl.formatMessage(problemMessages[r.problem]);
  }
}

/** "Now: “3” + “99”" and any notes about the elements. */
function currentText(
  intl: IntlShape,
  field: EditableField,
  resolution: SlotResolution,
): string | undefined {
  const parts: string[] = [];
  const notes: string[] = [];
  for (const role of ROLES_FOR_FIELD[field]) {
    const t = resolution.targets[role];
    if (
      t?.text != null &&
      !(t.state === "problem" && t.problem === "not_mapped")
    )
      parts.push(`“${t.text.replace(/\s+/g, " ")}”`);
    if (t?.state === "ok")
      notes.push(
        ...t.warnings.map((w) => intl.formatMessage(warningMessages[w])),
      );
  }
  if (parts.length === 0) return undefined;
  const now = intl.formatMessage(
    {
      defaultMessage: "In Canva now: {text}",
      description: "The text of a product field as it is on the page",
    },
    { text: parts.join(" + ") },
  );
  return notes.length > 0
    ? intl.formatMessage(
        {
          defaultMessage: "{now}. Check: {notes}",
          description: "Current text of a field, then things to check",
        },
        { now, notes: intl.formatList(notes) },
      )
    : now;
}

const FieldEditor = ({
  field,
  availability,
  resolution,
  value,
  error,
  disabled,
  onChange,
}: {
  field: EditableField;
  availability: FieldAvailability;
  resolution: SlotResolution;
  value: string;
  error?: UpdatePlan["errors"][EditableField];
  disabled: boolean;
  onChange: (value: string) => void;
}) => {
  const intl = useIntl();
  const blocked = availability.state === "blocked" ? availability : undefined;
  const description = currentText(intl, field, resolution);
  const multiline =
    (field === "nameEn" || field === "nameZh" || field === "size") &&
    value.includes("\n");
  return (
    <FormField
      label={intl.formatMessage(fieldMessages[field])}
      description={description}
      value={value}
      error={
        blocked
          ? blockedText(intl, blocked)
          : error
            ? intl.formatMessage(errorMessages[error])
            : undefined
      }
      control={(p) =>
        multiline ? (
          <MultilineInput
            {...p}
            value={value}
            minRows={2}
            disabled={disabled || blocked != null}
            onChange={onChange}
          />
        ) : (
          <TextInput
            {...p}
            value={value}
            disabled={disabled || blocked != null}
            onChange={onChange}
          />
        )
      }
    />
  );
};

const ReviewPanel = ({
  plan,
  confirmed,
  applying,
  onConfirm,
  onApply,
  onBack,
}: {
  plan: UpdatePlan;
  confirmed: boolean;
  applying: boolean;
  onConfirm: (confirmed: boolean) => void;
  onApply: () => void;
  onBack: () => void;
}) => {
  const intl = useIntl();
  return (
    <Box padding="2u" background="neutralSubtle" borderRadius="standard">
      <Rows spacing="2u">
        <Title size="xsmall">
          {intl.formatMessage(
            {
              defaultMessage:
                "Review {count, plural, one {# change} other {# changes}}",
              description: "Heading of the before/after review",
            },
            { count: plan.changes.length },
          )}
        </Title>
        {plan.changes.map((c) => (
          <Rows key={`${c.role}`} spacing="0.5u">
            <Text size="small" variant="bold">
              {intl.formatMessage(roleMessages[c.role])}
            </Text>
            <Text size="small" tone="tertiary">
              {intl.formatMessage(
                {
                  defaultMessage: "Before: {text}",
                  description: "Text of a field before the update",
                },
                { text: `“${c.before}”` },
              )}
            </Text>
            <Text size="small">
              {intl.formatMessage(
                {
                  defaultMessage: "After: {text}",
                  description: "Text of a field after the update",
                },
                { text: `“${c.after}”` },
              )}
            </Text>
          </Rows>
        ))}
        <Text size="small" tone="tertiary">
          {intl.formatMessage({
            defaultMessage:
              "Only these texts change. Fonts, colours, sizes, alignment and positions stay as they are. The app checks the page again before writing and changes nothing if it differs.",
            description: "Explains what applying an update does",
          })}
        </Text>
        <Checkbox
          checked={confirmed}
          disabled={applying}
          label={intl.formatMessage({
            defaultMessage: "I've checked these changes",
            description: "Confirmation checkbox before updating the design",
          })}
          onChange={(_v, checked) => onConfirm(checked)}
        />
        <Button
          variant="primary"
          stretch
          disabled={!confirmed}
          loading={applying}
          onClick={onApply}
        >
          {intl.formatMessage(
            {
              defaultMessage:
                "Apply {count, plural, one {# change} other {# changes}} to the design",
              description: "Button that writes the reviewed changes to Canva",
            },
            { count: plan.changes.length },
          )}
        </Button>
        <Button variant="tertiary" stretch disabled={applying} onClick={onBack}>
          {intl.formatMessage({
            defaultMessage: "Back to editing",
            description: "Leaves the review without changing anything",
          })}
        </Button>
      </Rows>
    </Box>
  );
};

const ResultAlert = ({
  result,
  slotNumber,
  onDismiss,
}: {
  result: ApplyResult;
  slotNumber?: number;
  onDismiss: () => void;
}) => {
  const intl = useIntl();
  switch (result.status) {
    case "applied":
      return (
        <Alert tone="positive" onDismiss={onDismiss}>
          {intl.formatMessage(
            {
              defaultMessage:
                "Updated {count, plural, one {# text} other {# texts}} in slot {slot}. To undo, use Undo in Canva.",
              description: "Shown after a product update was applied",
            },
            { count: result.changes.length, slot: slotNumber ?? "?" },
          )}
        </Alert>
      );
    case "stale":
      return (
        <Alert tone="warn" onDismiss={onDismiss}>
          {intl.formatMessage({
            defaultMessage:
              "The design changed after your review, so nothing was changed. The values were read again: check them and review again.",
            description: "Shown when the page changed between review and apply",
          })}
        </Alert>
      );
    case "blocked":
      return (
        <Alert tone="critical" onDismiss={onDismiss}>
          {intl.formatMessage({
            defaultMessage:
              "The checks failed when applying, so nothing was changed. See the fields below.",
            description: "Shown when validation failed at apply time",
          })}
        </Alert>
      );
    case "not_applied":
      return (
        <Alert tone="critical" onDismiss={onDismiss}>
          {intl.formatMessage(
            {
              defaultMessage:
                "Nothing was changed: {field} couldn't be updated because {reason}.",
              description: "Shown when a write was refused and nothing synced",
            },
            {
              field: intl.formatMessage(roleMessages[result.role]),
              reason: intl.formatMessage(notAppliedMessages[result.reason]),
            },
          )}
        </Alert>
      );
    case "unsupported_page":
      return (
        <Alert tone="critical" onDismiss={onDismiss}>
          {intl.formatMessage({
            defaultMessage:
              "This page type can't be edited by apps, so nothing was changed.",
            description: "Shown when the page doesn't support editing",
          })}
        </Alert>
      );
    default:
      return (
        <Alert tone="critical" onDismiss={onDismiss}>
          {intl.formatMessage(
            {
              defaultMessage:
                "The update failed: {message}. Check the design, and use Undo in Canva if anything changed.",
              description: "Shown when the SDK reported an error",
            },
            { message: result.message },
          )}
        </Alert>
      );
  }
};
