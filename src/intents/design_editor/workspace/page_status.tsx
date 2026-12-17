import { Alert, Button, Rows, Text } from "@canva/app-ui-kit";
import { FormattedMessage, useIntl } from "react-intl";
import type { FlyerWorkspace } from "./use_flyer_workspace";

/** Read/re-read button with a one-line summary of the page in memory. */
export const PageStatus = ({ ws }: { ws: FlyerWorkspace }) => {
  const intl = useIntl();
  const { page, snapshot } = ws;
  return (
    <Rows spacing="1u">
      <Button
        variant={snapshot ? "secondary" : "primary"}
        stretch
        loading={page.status === "loading"}
        disabled={page.status === "loading"}
        onClick={ws.readPage}
      >
        {snapshot
          ? intl.formatMessage({
              defaultMessage: "Read page again",
              description:
                "Button that re-reads the current Canva page, keeping regions and mappings",
            })
          : intl.formatMessage({
              defaultMessage: "Read current page",
              description:
                "Button that reads the current Canva page into the mapper (read-only)",
            })}
      </Button>
      {snapshot && (
        <Text size="small" tone="tertiary">
          {snapshot.dimensions ? (
            <FormattedMessage
              defaultMessage="Page {width} × {height} · {count} elements. Reading never changes the design."
              description="Summary of the page that was read"
              values={{
                width: snapshot.dimensions.width,
                height: snapshot.dimensions.height,
                count: snapshot.elements.length,
              }}
            />
          ) : (
            <FormattedMessage
              defaultMessage="Whiteboard · {count} elements. Reading never changes the design."
              description="Summary of a whiteboard page that was read"
              values={{ count: snapshot.elements.length }}
            />
          )}
        </Text>
      )}
      {page.status === "unsupported" && (
        <Alert tone="warn">
          <FormattedMessage
            defaultMessage="This page type is not supported. Open a fixed-size page such as a flyer, poster or presentation."
            description="Shown when the Design Editing API can't read the current page"
          />
        </Alert>
      )}
      {page.status === "error" && (
        <Alert tone="critical">
          <FormattedMessage
            defaultMessage="Could not read the page: {message}"
            description="Error shown when reading the design fails"
            values={{ message: page.message }}
          />
        </Alert>
      )}
      {ws.refreshReport && (
        <Alert tone="warn" onDismiss={ws.dismissRefreshReport}>
          <Rows spacing="0.5u">
            <Text size="small">
              <FormattedMessage
                defaultMessage="The page changed since it was last read. Mappings were matched again by position and content."
                description="Shown after re-reading a page whose content changed"
              />
            </Text>
            <Text size="small">
              <FormattedMessage
                defaultMessage="{count, plural, =0 {All fields were found again.} one {# field was not found.} other {# fields were not found.}}"
                description="Number of mapped fields not found after re-reading the page"
                values={{
                  count: ws.refreshReport.issues.filter(
                    (i) => i.type === "field_missing",
                  ).length,
                }}
              />
            </Text>
            <Text size="small">
              <FormattedMessage
                defaultMessage="{count, plural, =0 {No matches need review.} one {# match needs review: look for the Review badge.} other {# matches need review: look for the Review badge.}}"
                description="Number of weak matches after re-reading the page"
                values={{
                  count: ws.refreshReport.issues.filter(
                    (i) => i.type === "field_weak",
                  ).length,
                }}
              />
            </Text>
          </Rows>
        </Alert>
      )}
    </Rows>
  );
};
