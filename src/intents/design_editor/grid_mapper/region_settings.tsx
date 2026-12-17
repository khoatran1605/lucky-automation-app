import {
  Button,
  Column,
  Columns,
  FormField,
  Rows,
  SegmentedControl,
  Text,
  TextInput,
  Title,
} from "@canva/app-ui-kit";
import { FormattedMessage, useIntl } from "react-intl";
import type { Box } from "src/domain/geometry";
import type { Region } from "src/domain/grid";
import { MAX_COLUMNS, MAX_ROWS } from "src/domain/grid";
import type { MapperAction } from "src/domain/mapper_state";
import { NumberField } from "./number_field";

export const RegionSettings = ({
  region,
  index,
  act,
  onRemoved,
}: {
  region: Region;
  index: number;
  act(action: MapperAction): void;
  onRemoved(): void;
}) => {
  const intl = useIntl();
  const update = (patch: Partial<Omit<Region, "id" | "box">>) =>
    act({ type: "updateRegion", regionId: region.id, patch });
  const move = (patch: Partial<Box>) =>
    act({
      type: "moveRegion",
      regionId: region.id,
      box: { ...region.box, ...patch },
    });

  const number = (
    label: string,
    value: number,
    onChange: (n: number) => void,
    opts: { min?: number; max?: number } = {},
  ) => (
    <NumberField label={label} value={value} onChange={onChange} {...opts} />
  );

  return (
    <Rows spacing="1.5u">
      <Title size="xsmall">
        {region.name || (
          <FormattedMessage
            defaultMessage="Region {number}"
            description="Default name of a product region on the flyer"
            values={{ number: index + 1 }}
          />
        )}
      </Title>
      <FormField
        label={intl.formatMessage({
          defaultMessage: "Name",
          description: "Label for the region name input",
        })}
        value={region.name}
        control={(p) => (
          <TextInput
            {...p}
            value={region.name}
            placeholder={intl.formatMessage({
              defaultMessage: "e.g. Produce, Meat, Front page",
              description: "Placeholder for the region name input",
            })}
            onChange={(name) => update({ name })}
          />
        )}
      />
      <Columns spacing="1u">
        <Column>
          {number(
            intl.formatMessage({
              defaultMessage: "Rows",
              description: "Number of rows of product slots in a region",
            }),
            region.rows,
            (rows) => update({ rows }),
            { min: 1, max: MAX_ROWS },
          )}
        </Column>
        <Column>
          {number(
            intl.formatMessage({
              defaultMessage: "Columns",
              description: "Number of columns of product slots in a region",
            }),
            region.columns,
            (columns) => update({ columns }),
            { min: 1, max: MAX_COLUMNS },
          )}
        </Column>
      </Columns>
      <Columns spacing="1u">
        <Column>
          {number(
            intl.formatMessage({
              defaultMessage: "Gap across (px)",
              description:
                "Horizontal gap between product slot columns, in page pixels",
            }),
            region.gapX,
            (gapX) => update({ gapX }),
            { min: 0 },
          )}
        </Column>
        <Column>
          {number(
            intl.formatMessage({
              defaultMessage: "Gap down (px)",
              description:
                "Vertical gap between product slot rows, in page pixels",
            }),
            region.gapY,
            (gapY) => update({ gapY }),
            { min: 0 },
          )}
        </Column>
      </Columns>
      <FormField
        label={intl.formatMessage({
          defaultMessage: "Number slots",
          description: "Label for choosing the slot numbering order",
        })}

        control={(p) => (
          <SegmentedControl<Region["order"]>
            id={p.id}
            value={region.order}
            onChange={(order) => update({ order })}
            options={[
              {
                value: "rows",
                label: intl.formatMessage({
                  defaultMessage: "Across rows",
                  description: "Number product slots left to right, row by row",
                }),
              },
              {
                value: "columns",
                label: intl.formatMessage({
                  defaultMessage: "Down columns",
                  description:
                    "Number product slots top to bottom, column by column",
                }),
              },
            ]}
          />
        )}
      />
      <Text size="small" tone="tertiary">
        <FormattedMessage
          defaultMessage="Position and size (page px). You can also drag the region or its handles on the miniature, or nudge it with the arrow keys."
          description="Help text for the region position inputs"
        />
      </Text>
      <Columns spacing="1u">
        <Column>
          {number(
            intl.formatMessage({
              defaultMessage: "X",
              description: "Horizontal position input label",
            }),
            region.box.left,
            (left) => move({ left }),
          )}
        </Column>
        <Column>
          {number(
            intl.formatMessage({
              defaultMessage: "Y",
              description: "Vertical position input label",
            }),
            region.box.top,
            (top) => move({ top }),
          )}
        </Column>
      </Columns>
      <Columns spacing="1u">
        <Column>
          {number(
            intl.formatMessage({
              defaultMessage: "Width",
              description: "Width input label",
            }),
            region.box.width,
            (width) => move({ width: Math.max(1, width) }),
            { min: 1 },
          )}
        </Column>
        <Column>
          {number(
            intl.formatMessage({
              defaultMessage: "Height",
              description: "Height input label",
            }),
            region.box.height,
            (height) => move({ height: Math.max(1, height) }),
            { min: 1 },
          )}
        </Column>
      </Columns>
      <Button
        variant="tertiary"
        onClick={() => {
          act({ type: "removeRegion", regionId: region.id });
          onRemoved();
        }}
      >
        {intl.formatMessage({
          defaultMessage: "Delete region",
          description: "Button that removes the selected product region",
        })}
      </Button>
    </Rows>
  );
};
