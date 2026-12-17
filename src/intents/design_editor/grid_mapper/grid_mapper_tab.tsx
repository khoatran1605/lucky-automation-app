import {
  Alert,
  Button,
  FormField,
  Rows,
  SegmentedControl,
  Select,
  Text,
  TextInput,
  Title,
} from "@canva/app-ui-kit";
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { useCanvaSelection } from "src/canva/use_canva_selection";
import { countFlagged } from "src/domain/detection";
import type { Slot } from "src/domain/grid";
import { normalizeText } from "src/domain/text_patterns";
import * as styles from "styles/components.css";
import type {
  FlyerWorkspace,
  MapperMode,
} from "../workspace/use_flyer_workspace";
import { PageStatus } from "../workspace/page_status";
import { MiniaturePage } from "./miniature_page";
import { RegionSettings } from "./region_settings";
import {
  DetectedElements,
  FieldMapping,
  SlotAdjust,
  elementLabel,
} from "./slot_panel";

const ZOOMS = [1, 2, 4] as const;

export const GridMapperTab = ({ ws }: { ws: FlyerWorkspace }) => {
  const intl = useIntl();
  const { snapshot, state, slots, detection, ui, setUi, act } = ws;
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(1);
  const canvaSelection = useCanvaSelection(
    snapshot != null && ui.mode === "map",
  );

  const selectedSlot = slots.find((s) => s.id === ui.slotId);
  const selectedRegionIndex = state.regions.findIndex(
    (r) => r.id === ui.regionId,
  );
  const selectedRegion = state.regions[selectedRegionIndex];
  const slotDetection = selectedSlot
    ? detection?.slots[selectedSlot.id]
    : undefined;
  const slotAssignments =
    (selectedSlot && state.assignments[selectedSlot.id]) || {};

  const candidateKeys = useMemo(
    () => new Set(slotDetection?.candidates.map((c) => c.elementKey) ?? []),
    [slotDetection],
  );
  const flaggedKeys = useMemo(
    () =>
      new Set(
        slotDetection?.candidates
          .filter((c) => c.flags.length)
          .map((c) => c.elementKey) ?? [],
      ),
    [slotDetection],
  );
  const mappedKeys = useMemo(
    () =>
      new Set(
        Object.values(state.assignments).flatMap((fields) =>
          Object.values(fields).map((f) => f?.elementKey ?? ""),
        ),
      ),
    [state.assignments],
  );

  // Elements matching what the user selected in the Canva editor.
  const selectionKeys = useMemo(() => {
    if (!snapshot) return new Set<string>();
    const texts = new Set(
      canvaSelection.texts.map(normalizeText).filter(Boolean),
    );
    const refs = new Set(canvaSelection.imageRefs);
    return new Set(
      snapshot.elements
        .filter(
          (el) =>
            (el.text && texts.has(normalizeText(el.text.plaintext))) ||
            el.fills?.some((f) => f.kind === "image" && refs.has(f.ref)),
        )
        .map((el) => el.key),
    );
  }, [snapshot, canvaSelection]);

  const slotOfElement = (key: string): Slot | undefined =>
    slots.find((s) =>
      detection?.slots[s.id]?.candidates.some((c) => c.elementKey === key),
    );

  if (!snapshot) {
    return (
      <Rows spacing="2u">
        <Text>
          <FormattedMessage
            defaultMessage="Read the current page, then draw regions over the product areas. Each region is split into numbered product slots, and the elements inside each slot are mapped to product fields."
            description="Introduction to the Grid Mapper tab"
          />
        </Text>
        <PageStatus ws={ws} />
      </Rows>
    );
  }

  const activeSlots = slots.filter((s) => !s.disabled);
  const mappedFields = Object.values(state.assignments).reduce(
    (n, f) => n + Object.keys(f).length,
    0,
  );
  const flagged = detection ? countFlagged(detection) : 0;
  const slotOptions = activeSlots.map((s) => ({
    value: s.id,
    label: intl.formatMessage(
      {
        defaultMessage: "Slot {number}",
        description: "Product slot number in a picker",
      },
      { number: s.number },
    ),
  }));
  const allSlotsSelect = (
    <Select<string>
      stretch
      value={selectedSlot?.id ?? ""}
      placeholder={intl.formatMessage({
        defaultMessage: "Choose a slot",
        description: "Placeholder for the product slot picker",
      })}
      options={
        ui.mode === "slots"
          ? slots.map((s) => ({
              value: s.id,
              label:
                s.number != null
                  ? intl.formatMessage(
                      {
                        defaultMessage: "Slot {number}",
                        description: "Product slot number in a picker",
                      },
                      { number: s.number },
                    )
                  : intl.formatMessage({
                      defaultMessage: "Skipped slot",
                      description: "A slot that is disabled, in a picker",
                    }),
            }))
          : slotOptions
      }
      onChange={(slotId) =>
        setUi((u) => ({ ...u, slotId, elementKey: undefined }))
      }
    />
  );

  return (
    <Rows spacing="2u">
      <PageStatus ws={ws} />

      <SegmentedControl<MapperMode>
        value={ui.mode}
        onChange={(mode) =>
          setUi((u) => ({ ...u, mode, elementKey: undefined }))
        }
        options={[
          {
            value: "regions",
            label: intl.formatMessage({
              defaultMessage: "Regions",
              description: "Mapper mode: draw and edit product regions",
            }),
          },
          {
            value: "slots",
            label: intl.formatMessage({
              defaultMessage: "Slots",
              description: "Mapper mode: adjust individual product slots",
            }),
          },
          {
            value: "map",
            label: intl.formatMessage({
              defaultMessage: "Fields",
              description: "Mapper mode: map elements to product fields",
            }),
          },
        ]}
      />

      <Text size="small" tone="tertiary">
        {ui.mode === "regions" && (
          <FormattedMessage
            defaultMessage="Drag on the page to draw a region around a block of products. Drag a region to move it; drag its handles to resize it."
            description="Help text for regions mode"
          />
        )}
        {ui.mode === "slots" && (
          <FormattedMessage
            defaultMessage="Click a slot to select it, then drag it or its handles to fit an irregular product. Skip slots that hold no product."
            description="Help text for slots mode"
          />
        )}
        {ui.mode === "map" && (
          <FormattedMessage
            defaultMessage="Click a slot to see its elements (yellow outlines), then click an element or use the lists below to map it. Selecting text or an image in Canva outlines the matching element in blue."
            description="Help text for fields mode"
          />
        )}
      </Text>

      <div className={styles.toolbar}>
        <Text size="small">
          <FormattedMessage
            defaultMessage="Zoom"
            description="Label for the miniature zoom control"
          />
        </Text>
        <SegmentedControl<(typeof ZOOMS)[number]>
          value={zoom}
          onChange={setZoom}
          options={ZOOMS.map((z) => ({
            value: z,
            label: intl.formatMessage(
              {
                defaultMessage: "{zoom}×",
                description: "Zoom level of the page miniature, e.g. 2×",
              },
              { zoom: z },
            ),
          }))}
        />
      </div>

      <MiniaturePage
        snapshot={snapshot}
        regions={state.regions}
        slots={slots}
        mode={ui.mode}
        zoom={zoom}
        selectedRegionId={ui.regionId}
        selectedSlotId={ui.slotId}
        selectedElementKey={ui.elementKey}
        candidateKeys={candidateKeys}
        mappedKeys={mappedKeys}
        flaggedKeys={flaggedKeys}
        selectionKeys={selectionKeys}
        onCreateRegion={(box) => {
          act({ type: "addRegion", box });
          setUi((u) => ({ ...u, regionId: `r${state.regionCounter + 1}` }));
        }}
        onChangeRegionBox={(regionId, box) =>
          act({ type: "moveRegion", regionId, box })
        }
        onChangeSlotBox={(slotId, box) =>
          act({ type: "setSlotBox", slotId, box })
        }
        onSelectRegion={(regionId) => setUi((u) => ({ ...u, regionId }))}
        onSelectSlot={(slotId) =>
          setUi((u) => ({ ...u, slotId, elementKey: undefined }))
        }
        onSelectElement={(elementKey) => setUi((u) => ({ ...u, elementKey }))}
      />

      <Text size="small" tone="tertiary">
        {[
          intl.formatMessage(
            {
              defaultMessage:
                "{count, plural, one {# region} other {# regions}}",
              description: "Number of product regions",
            },
            { count: state.regions.length },
          ),
          intl.formatMessage(
            {
              defaultMessage: "{count, plural, one {# slot} other {# slots}}",
              description: "Number of product slots",
            },
            { count: activeSlots.length },
          ),
          intl.formatMessage(
            {
              defaultMessage:
                "{count, plural, one {# mapped field} other {# mapped fields}}",
              description: "Number of mapped fields",
            },
            { count: mappedFields },
          ),
          intl.formatMessage(
            {
              defaultMessage: "{count} to review",
              description: "Number of detected elements that need review",
            },
            { count: flagged },
          ),
        ].join(" · ")}
      </Text>

      {ui.mode === "map" && selectionKeys.size > 0 && (
        <Alert tone="info">
          <Rows spacing="1u">
            <Text size="small">
              <FormattedMessage
                defaultMessage="Your Canva selection matches {count, plural, one {# element} other {# elements}} (blue)."
                description="Shown when the selection in the Canva editor matches elements in the mapper"
                values={{ count: selectionKeys.size }}
              />
            </Text>
            {[...selectionKeys].slice(0, 3).map((key) => {
              const el = snapshot.byKey.get(key);
              const slot = slotOfElement(key);
              if (!el) return null;
              return (
                <Button
                  key={key}
                  variant="secondary"
                  size="small"
                  disabled={!slot}
                  onClick={() =>
                    slot &&
                    setUi((u) => ({ ...u, slotId: slot.id, elementKey: key }))
                  }
                >
                  {slot
                    ? intl.formatMessage(
                        {
                          defaultMessage: "Show {element} in slot {number}",
                          description:
                            "Button that selects the element matching the Canva selection",
                        },
                        {
                          element: elementLabel(intl, snapshot, el),
                          number: slot.number,
                        },
                      )
                    : intl.formatMessage(
                        {
                          defaultMessage: "{element} is not in a slot",
                          description:
                            "The element matching the Canva selection is outside every slot",
                        },
                        { element: elementLabel(intl, snapshot, el) },
                      )}
                </Button>
              );
            })}
          </Rows>
        </Alert>
      )}

      {ui.mode === "regions" && (
        <Rows spacing="1.5u">
          {state.regions.length > 0 && (
            <div className={styles.toolbar}>
              {state.regions.map((r, i) => (
                <Button
                  key={r.id}
                  size="small"
                  variant="secondary"
                  pressed={r.id === ui.regionId}
                  onClick={() => setUi((u) => ({ ...u, regionId: r.id }))}
                >
                  {r.name ||
                    intl.formatMessage(
                      {
                        defaultMessage: "Region {number}",
                        description:
                          "Default name of a product region on the flyer",
                      },
                      { number: i + 1 },
                    )}
                </Button>
              ))}
            </div>
          )}
          {selectedRegion ? (
            <RegionSettings
              region={selectedRegion}
              index={selectedRegionIndex}
              act={act}
              onRemoved={() => setUi((u) => ({ ...u, regionId: undefined }))}
            />
          ) : (
            <Text size="small" tone="tertiary">
              {state.regions.length === 0 ? (
                <FormattedMessage
                  defaultMessage="No regions yet. Drag on the page above to draw one."
                  description="Shown in regions mode before any region exists"
                />
              ) : (
                <FormattedMessage
                  defaultMessage="Click a region to edit its rows, columns and gaps."
                  description="Shown in regions mode when no region is selected"
                />
              )}
            </Text>
          )}
        </Rows>
      )}

      {ui.mode === "slots" && (
        <Rows spacing="1.5u">
          {slots.length === 0 ? (
            <Text size="small" tone="tertiary">
              <FormattedMessage
                defaultMessage="Draw a region first."
                description="Shown when there are no slots to adjust"
              />
            </Text>
          ) : (
            allSlotsSelect
          )}
          {selectedSlot && <SlotAdjust slot={selectedSlot} act={act} />}
        </Rows>
      )}

      {ui.mode === "map" && (
        <Rows spacing="2u">
          <Button
            variant="primary"
            stretch
            disabled={activeSlots.length === 0}
            onClick={() => ws.suggest(activeSlots.map((s) => s.id))}
          >
            {intl.formatMessage({
              defaultMessage: "Suggest fields for all slots",
              description:
                "Button that suggests field mappings for every product slot; confirmed fields are kept",
            })}
          </Button>
          <FormField
            label={intl.formatMessage({
              defaultMessage: "Location badge words",
              description:
                "Label for the keywords that identify a location-specific badge",
            })}
            description={intl.formatMessage({
              defaultMessage: "Comma-separated, e.g. Calgary, Edmonton, 仅限",
              description: "Help for the location keywords input",
            })}
            control={(p) => (
              <TextInput
                id={p.id}
                defaultValue={state.locationKeywords.join(", ")}
                onBlur={(e) =>
                  act({
                    type: "setLocationKeywords",
                    keywords: e.currentTarget.value
                      .split(",")
                      .map((k) => k.trim())
                      .filter(Boolean),
                  })
                }
              />
            )}
          />
          {activeSlots.length > 0 && allSlotsSelect}
          {selectedSlot && (
            <>
              <Title size="small">
                <FormattedMessage
                  defaultMessage="Slot {number}"
                  description="Heading for the selected product slot"
                  values={{ number: selectedSlot.number }}
                />
              </Title>
              <FieldMapping
                snapshot={snapshot}
                slot={selectedSlot}
                detection={slotDetection}
                assignments={slotAssignments}
                selectedElementKey={ui.elementKey}
                act={act}
                onSelectElement={(elementKey) =>
                  setUi((u) => ({ ...u, elementKey }))
                }
                onSuggest={() => ws.suggest([selectedSlot.id])}
                onCopyToRegion={() =>
                  ws.copyLayout(
                    selectedSlot.id,
                    activeSlots
                      .filter((s) => s.regionId === selectedSlot.regionId)
                      .map((s) => s.id),
                  )
                }
                onCopyToAll={() =>
                  ws.copyLayout(
                    selectedSlot.id,
                    activeSlots.map((s) => s.id),
                  )
                }
              />
              <DetectedElements
                snapshot={snapshot}
                detection={slotDetection}
                assignments={slotAssignments}
                selectedElementKey={ui.elementKey}
                onSelectElement={(elementKey) =>
                  setUi((u) => ({ ...u, elementKey }))
                }
              />
            </>
          )}
        </Rows>
      )}
    </Rows>
  );
};
