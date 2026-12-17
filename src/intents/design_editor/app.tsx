import { Alert, Button, Rows, Text, Title } from "@canva/app-ui-kit";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import * as styles from "styles/components.css";
import { ElementCard } from "./element_card";
import type { InspectedElement, PageInspection } from "./inspect_design";
import { inspectCurrentPage } from "./inspect_design";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; inspection: PageInspection }
  | { status: "error"; message: string };

function countByType(elements: InspectedElement[]) {
  const counts = new Map<string, number>();
  elements.forEach((el) => counts.set(el.type, (counts.get(el.type) ?? 0) + 1));
  return [...counts.entries()].map(([type, n]) => `${type}: ${n}`).join(", ");
}

export const App = () => {
  const intl = useIntl();
  const [state, setState] = useState<State>({ status: "idle" });

  const onInspect = async () => {
    setState({ status: "loading" });
    try {
      const inspection = await inspectCurrentPage();
      setState({ status: "done", inspection });
    } catch (e) {
      setState({
        status: "error",
        message: e instanceof Error ? e.message : String(e),
      });
    }
  };

  return (
    <div className={styles.scrollContainer}>
      <Rows spacing="2u">
        <Text>
          <FormattedMessage
            defaultMessage="Read every element on the current page and show its type, text, position and size. This does not change your design."
            description="Explains what the inspect button does"
          />
        </Text>

        <Button
          variant="primary"
          onClick={onInspect}
          loading={state.status === "loading"}
          disabled={state.status === "loading"}
          stretch
        >
          {intl.formatMessage({
            defaultMessage: "Inspect current page",
            description:
              "Button that reads all elements on the current page without changing them",
          })}
        </Button>

        {state.status === "error" && (
          <Alert tone="critical">
            <FormattedMessage
              defaultMessage="Could not read the page: {message}"
              description="Error shown when reading the design fails"
              values={{ message: state.message }}
            />
          </Alert>
        )}

        {state.status === "done" &&
          state.inspection.status === "unsupported_page" && (
            <Alert tone="warn">
              <FormattedMessage
                defaultMessage="This page type is not supported. The Design Editing API only reads fixed-size pages (such as posters, flyers and presentations) and whiteboards, not docs."
                description="Warning shown when the current page cannot be read by the Design Editing API"
              />
            </Alert>
          )}

        {state.status === "done" && state.inspection.status === "ok" && (
          <InspectionResult inspection={state.inspection} />
        )}
      </Rows>
    </div>
  );
};

const InspectionResult = ({
  inspection,
}: {
  inspection: Extract<PageInspection, { status: "ok" }>;
}) => {
  const { elements, dimensions } = inspection;
  const topLevelCount = elements.filter((el) => el.depth === 0).length;

  return (
    <Rows spacing="1u">
      <Title size="small">
        <FormattedMessage
          defaultMessage="{count, plural, one {# element} other {# elements}} found"
          description="Heading with the number of elements found on the page, including elements inside groups"
          values={{ count: elements.length }}
        />
      </Title>

      <Text size="small" tone="tertiary">
        {dimensions ? (
          <FormattedMessage
            defaultMessage="Page size: {width} × {height}. Top-level elements: {topLevel}."
            description="Page width and height in pixels, and how many elements are not inside a group"
            values={{
              width: dimensions.width,
              height: dimensions.height,
              topLevel: topLevelCount,
            }}
          />
        ) : (
          <FormattedMessage
            defaultMessage="Page size: unbounded (whiteboard). Top-level elements: {topLevel}."
            description="Shown for whiteboard pages, which have no fixed size"
            values={{ topLevel: topLevelCount }}
          />
        )}
      </Text>

      {elements.length > 0 && (
        <Text size="small" tone="tertiary">
          <FormattedMessage
            defaultMessage="By type: {summary}"
            description="Number of elements of each type, e.g. 'text: 3, rect: 2'"
            values={{ summary: countByType(elements) }}
          />
        </Text>
      )}

      {inspection.locked && (
        <Alert tone="info">
          <FormattedMessage
            defaultMessage="This page is locked."
            description="Shown when the inspected page is locked"
          />
        </Alert>
      )}

      {elements.map((element) => (
        <ElementCard key={element.path} element={element} />
      ))}
    </Rows>
  );
};
