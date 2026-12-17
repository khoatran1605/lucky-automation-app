import {
  Alert,
  Badge,
  Box,
  Button,
  Column,
  Columns,
  Rows,
  Select,
  Text,
  Title,
} from "@canva/app-ui-kit";
import type { IntlShape } from "react-intl";
import { FormattedMessage, useIntl } from "react-intl";
import type { SlotDetection } from "src/domain/detection";
import type { Slot } from "src/domain/grid";
import type {
  AssignmentStatus,
  MapperAction,
  SlotAssignments,
} from "src/domain/mapper_state";
import type { PageElement, PageSnapshot } from "src/domain/page_snapshot";
import { elementPreviewText } from "src/domain/role_suggestion";
import type { FieldRole } from "src/domain/roles";
import { FIELD_ROLES, roleAccepts } from "src/domain/roles";
import * as styles from "styles/components.css";
import {
  exclusionMessages,
  flagMessages,
  kindMessages,
  reasonMessages,
  roleMessages,
  statusMessages,
} from "../messages";
import { NumberField } from "./number_field";

const STATUS_TONES = {
  suggested: "info",
  confirmed: "positive",
  review: "warn",
} as const satisfies Record<AssignmentStatus, string>;

const MAX_PREVIEW = 32;

/** Short, readable label for an element, e.g. `#12 Text “Fuji Apple”`. */
export function elementLabel(
  intl: IntlShape,
  snapshot: PageSnapshot,
  el: PageElement,
) {
  const kind = el.fills?.some((f) => f.kind === "image")
    ? intl.formatMessage({
        defaultMessage: "Image",
        description: "Element label for an element that shows an image",
      })
    : intl.formatMessage(kindMessages[el.kind]);
  const preview = elementPreviewText(snapshot, el);
  const text =
    preview.length > MAX_PREVIEW
      ? `${preview.slice(0, MAX_PREVIEW - 1)}…`
      : preview;
  return text
    ? intl.formatMessage(
        {
          defaultMessage: "#{key} {kind} “{text}”",
          description: "Label for a design element: its number, type and text",
        },
        { key: el.key, kind, text },
      )
    : intl.formatMessage(
        {
          defaultMessage: "#{key} {kind}",
          description:
            "Label for a design element without text: its number and type",
        },
        { key: el.key, kind },
      );
}

export const SlotAdjust = ({
  slot,
  act,
}: {
  slot: Slot;
  act(action: MapperAction): void;
}) => {
  const intl = useIntl();
  const set = (patch: Partial<Slot["box"]>) =>
    act({
      type: "setSlotBox",
      slotId: slot.id,
      box: { ...slot.box, ...patch },
    });
  return (
    <Rows spacing="1u">
      <Text size="small" tone="tertiary">
        <FormattedMessage
          defaultMessage="Drag the slot or its handles on the miniature, or type exact values (page px)."
          description="Help text for adjusting a single product slot"
        />
      </Text>
      <Columns spacing="1u">
        <Column>
          <NumberField
            label={intl.formatMessage({
              defaultMessage: "X",
              description: "Horizontal position input label",
            })}
            value={slot.box.left}
            onChange={(left) => set({ left })}
          />
        </Column>
        <Column>
          <NumberField
            label={intl.formatMessage({
              defaultMessage: "Y",
              description: "Vertical position input label",
            })}
            value={slot.box.top}
            onChange={(top) => set({ top })}
          />
        </Column>
      </Columns>
      <Columns spacing="1u">
        <Column>
          <NumberField
            label={intl.formatMessage({
              defaultMessage: "Width",
              description: "Width input label",
            })}
            value={slot.box.width}
            min={1}
            onChange={(width) => set({ width: Math.max(1, width) })}
          />
        </Column>
        <Column>
          <NumberField
            label={intl.formatMessage({
              defaultMessage: "Height",
              description: "Height input label",
            })}
            value={slot.box.height}
            min={1}
            onChange={(height) => set({ height: Math.max(1, height) })}
          />
        </Column>
      </Columns>
      <div className={styles.toolbar}>
        <Button
          variant="secondary"
          size="small"
          disabled={!slot.adjusted}
          onClick={() => act({ type: "resetSlot", slotId: slot.id })}
        >
          {intl.formatMessage({
            defaultMessage: "Reset to grid",
            description: "Button that removes manual adjustments from a slot",
          })}
        </Button>
        <Button
          variant="secondary"
          size="small"
          onClick={() =>
            act({
              type: "setSlotDisabled",
              slotId: slot.id,
              disabled: !slot.disabled,
            })
          }
        >
          {slot.disabled
            ? intl.formatMessage({
                defaultMessage: "Use this slot",
                description: "Button that re-enables a skipped slot",
              })
            : intl.formatMessage({
                defaultMessage: "Skip this slot",
                description:
                  "Button that disables a slot (e.g. an empty or merged cell)",
              })}
        </Button>
      </div>
    </Rows>
  );
};

type FieldMappingProps = {
  snapshot: PageSnapshot;
  slot: Slot;
  detection: SlotDetection | undefined;
  assignments: SlotAssignments;
  selectedElementKey?: string;
  act(action: MapperAction): void;
  onSelectElement(key: string | undefined): void;
  onSuggest(): void;
  onCopyToRegion(): void;
  onCopyToAll(): void;
};

export const FieldMapping = (props: FieldMappingProps) => {
  const { snapshot, slot, detection, assignments, act } = props;
  const intl = useIntl();
  const candidates = detection?.candidates ?? [];
  const flagsOf = new Map(candidates.map((c) => [c.elementKey, c.flags]));
  const roleOf = new Map(
    Object.entries(assignments).map(([role, f]) => [
      f?.elementKey,
      role as FieldRole,
    ]),
  );
  const mappedCount = Object.keys(assignments).length;
  const pending = Object.values(assignments).filter(
    (f) => f?.status !== "confirmed",
  ).length;

  const optionsFor = (role: FieldRole) => {
    const keys = candidates
      .map((c) => c.elementKey)
      .filter((k) => {
        const el = snapshot.byKey.get(k);
        return el != null && roleAccepts(role, el.kind);
      });
    const assigned = assignments[role]?.elementKey;
    if (assigned && !keys.includes(assigned)) keys.unshift(assigned);
    return [
      {
        value: "",
        label: intl.formatMessage({
          defaultMessage: "Not mapped",
          description: "Option for a flyer field with no element assigned",
        }),
      },
      ...keys.flatMap((k) => {
        const el = snapshot.byKey.get(k);
        if (!el) return [];
        const flags = flagsOf.get(k) ?? [];
        const usedBy = roleOf.get(k);
        const notes = [
          ...flags.map((f) => intl.formatMessage(flagMessages[f])),
          ...(usedBy && usedBy !== role
            ? [
                intl.formatMessage(
                  {
                    defaultMessage: "now: {field}",
                    description:
                      "Note that an element is currently mapped to another field",
                  },
                  { field: intl.formatMessage(roleMessages[usedBy]) },
                ),
              ]
            : []),
        ];
        return [
          {
            value: k,
            label: elementLabel(intl, snapshot, el),
            description: notes.join(" · ") || undefined,
          },
        ];
      }),
    ];
  };

  const selected = props.selectedElementKey
    ? snapshot.byKey.get(props.selectedElementKey)
    : undefined;

  return (
    <Rows spacing="2u">
      <div className={styles.toolbar}>
        <Button
          variant="secondary"
          size="small"
          onClick={props.onSuggest}
          disabled={candidates.length === 0}
        >
          {intl.formatMessage({
            defaultMessage: "Suggest fields",
            description: "Button that suggests field mappings for this slot",
          })}
        </Button>
        <Button
          variant="secondary"
          size="small"
          disabled={pending === 0}
          onClick={() => act({ type: "confirmSlot", slotId: slot.id })}
        >
          {intl.formatMessage({
            defaultMessage: "Confirm all",
            description:
              "Button that confirms every suggested field in this slot",
          })}
        </Button>
        <Button
          variant="tertiary"
          size="small"
          disabled={mappedCount === 0}
          onClick={props.onCopyToRegion}
        >
          {intl.formatMessage({
            defaultMessage: "Copy layout to region",
            description:
              "Button that applies this slot's mapping to the other slots of its region",
          })}
        </Button>
        <Button
          variant="tertiary"
          size="small"
          disabled={mappedCount === 0}
          onClick={props.onCopyToAll}
        >
          {intl.formatMessage({
            defaultMessage: "Copy layout to all slots",
            description:
              "Button that applies this slot's mapping to every other slot",
          })}
        </Button>
      </div>

      {selected && (
        <Alert tone="info" onDismiss={() => props.onSelectElement(undefined)}>
          <Rows spacing="1u">
            <Text size="small">
              <FormattedMessage
                defaultMessage="Selected: {element}. Choose the field it fills:"
                description="Shown after clicking an element on the miniature"
                values={{ element: elementLabel(intl, snapshot, selected) }}
              />
            </Text>
            <Select<string>
              stretch
              value={roleOf.get(selected.key) ?? ""}
              options={[
                {
                  value: "",
                  label: intl.formatMessage({
                    defaultMessage: "Choose a field",
                    description:
                      "Placeholder option when assigning a field to the selected element",
                  }),
                },
                ...FIELD_ROLES.filter((r) =>
                  roleAccepts(r.id, selected.kind),
                ).map((r) => ({
                  value: r.id,
                  label: intl.formatMessage(roleMessages[r.id]),
                })),
              ]}
              onChange={(role) => {
                if (role)
                  act({
                    type: "assign",
                    slotId: slot.id,
                    role: role as FieldRole,
                    elementKey: selected.key,
                  });
              }}
            />
          </Rows>
        </Alert>
      )}

      {FIELD_ROLES.map(({ id: role }) => {
        const field = assignments[role];
        return (
          <Rows key={role} spacing="0.5u">
            <div className={styles.fieldRow}>
              <Text size="small" variant="bold">
                {intl.formatMessage(roleMessages[role])}
              </Text>
              {field && (
                <Badge
                  tone={STATUS_TONES[field.status]}
                  text={intl.formatMessage(statusMessages[field.status])}
                />
              )}
            </div>
            <Select<string>
              stretch
              value={field?.elementKey ?? ""}
              options={optionsFor(role)}
              onChange={(key) =>
                key
                  ? act({
                      type: "assign",
                      slotId: slot.id,
                      role,
                      elementKey: key,
                    })
                  : act({ type: "unassign", slotId: slot.id, role })
              }
            />
            {field && field.status !== "confirmed" && (
              <div className={styles.fieldRow}>
                <Text size="xsmall" tone="tertiary">
                  {[
                    field.confidence != null
                      ? intl.formatMessage(
                          {
                            defaultMessage: "{score, number, percent} match",
                            description: "How confident a suggestion is",
                          },
                          { score: field.confidence },
                        )
                      : undefined,
                    ...(field.reasons ?? []).map((r) =>
                      intl.formatMessage(reasonMessages[r]),
                    ),
                    field.ambiguous
                      ? intl.formatMessage({
                          defaultMessage: "another element is similar",
                          description:
                            "Note that a suggestion was a close call",
                        })
                      : undefined,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <Button
                  variant="tertiary"
                  size="small"
                  onClick={() =>
                    act({ type: "confirm", slotId: slot.id, role })
                  }
                >
                  {intl.formatMessage({
                    defaultMessage: "Confirm",
                    description: "Button that confirms one suggested field",
                  })}
                </Button>
              </div>
            )}
          </Rows>
        );
      })}
    </Rows>
  );
};

export const DetectedElements = ({
  snapshot,
  detection,
  assignments,
  selectedElementKey,
  onSelectElement,
}: {
  snapshot: PageSnapshot;
  detection: SlotDetection | undefined;
  assignments: SlotAssignments;
  selectedElementKey?: string;
  onSelectElement(key: string): void;
}) => {
  const intl = useIntl();
  const candidates = detection?.candidates ?? [];
  const roleOf = new Map(
    Object.entries(assignments).map(([role, f]) => [
      f?.elementKey,
      role as FieldRole,
    ]),
  );
  const excluded = detection?.excluded ?? [];
  const flagged = candidates.filter((c) => c.flags.length > 0).length;

  return (
    <Rows spacing="1u">
      <Title size="xsmall">
        <FormattedMessage
          defaultMessage="Detected elements ({count})"
          description="Heading of the list of elements found inside the selected product slot"
          values={{ count: candidates.length }}
        />
      </Title>
      {flagged > 0 && (
        <Alert tone="warn">
          <FormattedMessage
            defaultMessage="{count, plural, one {# element needs} other {# elements need}} review: they overlap the slot edge or another element."
            description="Warning about elements in a slot that may belong to another slot"
            values={{ count: flagged }}
          />
        </Alert>
      )}
      {candidates.length === 0 && (
        <Text size="small" tone="tertiary">
          <FormattedMessage
            defaultMessage="No elements found in this slot. Adjust the slot so it covers one product."
            description="Shown when a product slot contains no elements"
          />
        </Text>
      )}
      {candidates.map((c) => {
        const el = snapshot.byKey.get(c.elementKey);
        if (!el) return null;
        const role = roleOf.get(c.elementKey);
        const isSelected = selectedElementKey === c.elementKey;
        return (
          <div
            key={c.elementKey}
            className={el.depth > 0 ? styles.groupChild : undefined}
          >
            <Box
              padding="1u"
              background={isSelected ? "neutral" : "neutralSubtle"}
              borderRadius="standard"
            >
              <Rows spacing="0.5u">
                <div className={styles.fieldRow}>
                  <Button
                    variant="tertiary"
                    size="small"
                    onClick={() => onSelectElement(c.elementKey)}
                  >
                    {elementLabel(intl, snapshot, el)}
                  </Button>
                  {role && (
                    <Badge
                      tone="positive"
                      text={intl.formatMessage(roleMessages[role])}
                    />
                  )}
                </div>
                {c.flags.length > 0 && (
                  <div className={styles.legend}>
                    {c.flags.map((f) => (
                      <Badge
                        key={f}
                        tone="warn"
                        text={intl.formatMessage(flagMessages[f])}
                      />
                    ))}
                  </div>
                )}
              </Rows>
            </Box>
          </div>
        );
      })}
      {excluded.length > 0 && (
        <Text size="xsmall" tone="tertiary">
          {intl.formatMessage(
            {
              defaultMessage: "Left out: {list}",
              description:
                "Summary of elements touching the slot that were excluded, e.g. 'Shared background ×2'",
            },
            {
              list: Object.entries(
                excluded.reduce<Record<string, number>>((acc, e) => {
                  acc[e.reason] = (acc[e.reason] ?? 0) + 1;
                  return acc;
                }, {}),
              )
                .map(
                  ([reason, n]) =>
                    `${intl.formatMessage(exclusionMessages[reason as keyof typeof exclusionMessages])} ×${n}`,
                )
                .join(", "),
            },
          )}
        </Text>
      )}
    </Rows>
  );
};
