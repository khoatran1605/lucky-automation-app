import { Badge, Box, Rows, Text } from "@canva/app-ui-kit";
import type { ComponentProps } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import * as styles from "styles/components.css";
import type { InspectedElement } from "./inspect_design";

type BadgeTone = ComponentProps<typeof Badge>["tone"];

const TYPE_TONES: Record<InspectedElement["type"], BadgeTone> = {
  text: "info",
  rect: "positive",
  shape: "assist",
  group: "contrast",
  embed: "warn",
  unsupported: "critical",
};

/** Rounds to at most 2 decimal places for display. */
const fmt = (value: number) => String(Math.round(value * 100) / 100);

export const ElementCard = ({ element }: { element: InspectedElement }) => {
  const intl = useIntl();
  const isChild = element.depth > 0;

  return (
    <div className={isChild ? styles.groupChild : undefined}>
      <Box padding="1.5u" background="neutralSubtle" borderRadius="standard">
        <Rows spacing="0.5u">
          <div className={styles.elementHeader}>
            <Text size="small" variant="bold">
              <FormattedMessage
                defaultMessage="#{path}"
                description="Element number on the page, e.g. #3, or #3.1 for the first element inside group #3"
                values={{ path: element.path }}
              />
            </Text>
            <Badge tone={TYPE_TONES[element.type]} text={element.type} />
            {element.locked && (
              <Badge
                tone="warn"
                text={intl.formatMessage({
                  defaultMessage: "locked",
                  description:
                    "Badge shown on an element that is locked in the design",
                })}
              />
            )}
          </div>

          {element.text !== undefined && (
            <Text size="small">
              <FormattedMessage
                defaultMessage="Text: “{text}”"
                description="Plain text content of a text element"
                values={{ text: element.text }}
              />
            </Text>
          )}

          <Text size="small" tone="tertiary">
            <FormattedMessage
              defaultMessage="Position: x {left}, y {top}"
              description="Element position on the page, in pixels. x is distance from the left edge, y from the top edge."
              values={{
                left: fmt(element.pageLeft),
                top: fmt(element.pageTop),
              }}
            />
          </Text>

          {isChild && (
            <Text size="small" tone="tertiary">
              <FormattedMessage
                defaultMessage="Position in group: x {left}, y {top}"
                description="Element position relative to the group that contains it, in pixels."
                values={{ left: fmt(element.left), top: fmt(element.top) }}
              />
            </Text>
          )}

          <Text size="small" tone="tertiary">
            <FormattedMessage
              defaultMessage="Size: {width} × {height}"
              description="Element width and height, in pixels"
              values={{
                width: fmt(element.width),
                height: fmt(element.height),
              }}
            />
          </Text>

          {(element.rotation !== 0 || element.transparency !== 0) && (
            <Text size="small" tone="tertiary">
              <FormattedMessage
                defaultMessage="Rotation: {rotation}°, transparency: {transparency}"
                description="Element rotation in degrees, and transparency from 0 to 1"
                values={{
                  rotation: fmt(element.rotation),
                  transparency: fmt(element.transparency),
                }}
              />
            </Text>
          )}

          {element.fill && (
            <Text size="small" tone="tertiary">
              <FormattedMessage
                defaultMessage="Fill: {fill}"
                description="Element fill: image, video, or a hex color"
                values={{ fill: element.fill }}
              />
            </Text>
          )}

          {element.pathCount !== undefined && (
            <Text size="small" tone="tertiary">
              <FormattedMessage
                defaultMessage="Paths: {count}"
                description="Number of vector paths in a shape element"
                values={{ count: element.pathCount }}
              />
            </Text>
          )}

          {element.childCount !== undefined && (
            <Text size="small" tone="tertiary">
              <FormattedMessage
                defaultMessage="Elements in group: {count}"
                description="Number of elements inside a group element"
                values={{ count: element.childCount }}
              />
            </Text>
          )}

          {element.url && (
            <Text size="small" tone="tertiary">
              <FormattedMessage
                defaultMessage="URL: {url}"
                description="URL of an embedded media element"
                values={{ url: element.url }}
              />
            </Text>
          )}
        </Rows>
      </Box>
    </div>
  );
};
