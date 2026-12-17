import {
  Alert,
  Box,
  Button,
  FileInput,
  FormField,
  MultilineInput,
  Rows,
  Text,
  TextInput,
  Title,
} from "@canva/app-ui-kit";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import type { FlyerTemplate } from "src/domain/template";
import type {
  ValidationIssue,
  ValidationReport,
} from "src/domain/template_mapping";
import * as styles from "styles/components.css";
import { roleMessages } from "../messages";
import { PageStatus } from "../workspace/page_status";
import type {
  FlyerWorkspace,
  TemplateDetails,
} from "../workspace/use_flyer_workspace";

const MAX_ISSUES_SHOWN = 25;

const fieldCount = (t: FlyerTemplate) =>
  t.pages.reduce(
    (n, p) =>
      n +
      Object.values(p.slots).reduce(
        (m, s) => m + Object.keys(s.fields).length,
        0,
      ),
    0,
  );

export const ValidationReportView = ({
  report,
  ws,
  onShowSlot,
}: {
  report: ValidationReport;
  ws: FlyerWorkspace;
  onShowSlot(slotId: string): void;
}) => {
  const intl = useIntl();
  const slotNumber = (slotId: string) =>
    ws.slots.find((s) => s.id === slotId)?.number;
  const tone =
    report.status === "valid"
      ? "positive"
      : report.status === "invalid"
        ? "critical"
        : "warn";

  const describe = (issue: ValidationIssue): string => {
    switch (issue.type) {
      case "page_resized":
        return issue.scaled
          ? intl.formatMessage(
              {
                defaultMessage:
                  "Page size changed from {ew} × {eh} to {aw} × {ah}; regions were scaled to fit.",
                description: "Validation issue: page resized in proportion",
              },
              {
                ew: issue.expected.width,
                eh: issue.expected.height,
                aw: issue.actual.width,
                ah: issue.actual.height,
              },
            )
          : intl.formatMessage(
              {
                defaultMessage:
                  "Page shape changed from {ew} × {eh} to {aw} × {ah}. Redraw or move the regions.",
                description: "Validation issue: page has different proportions",
              },
              {
                ew: issue.expected.width,
                eh: issue.expected.height,
                aw: issue.actual.width,
                ah: issue.actual.height,
              },
            );
      case "content_changed":
        return intl.formatMessage(
          {
            defaultMessage:
              "The page now has {actual} elements (template: {expected}). The design may have changed.",
            description: "Validation issue: element count changed",
          },
          { actual: issue.actualCount, expected: issue.expectedCount },
        );
      case "field_missing":
        return intl.formatMessage(
          {
            defaultMessage:
              "Slot {slot}: {field} not found{sample, select, none {} other { (was “{sample}”)}}.",
            description: "Validation issue: a mapped field could not be found",
          },
          {
            slot: slotNumber(issue.slotId) ?? "?",
            field: intl.formatMessage(roleMessages[issue.role]),
            sample: issue.sample || "none",
          },
        );
      case "field_weak":
        return intl.formatMessage(
          {
            defaultMessage:
              "Slot {slot}: {field} found with a weak match ({score, number, percent}).",
            description: "Validation issue: a mapped field matched weakly",
          },
          {
            slot: slotNumber(issue.slotId) ?? "?",
            field: intl.formatMessage(roleMessages[issue.role]),
            score: issue.score,
          },
        );
      case "slot_removed":
        return intl.formatMessage(
          {
            defaultMessage:
              "A mapped slot ({slotId}) no longer exists in the regions.",
            description:
              "Validation issue: a slot in the template no longer exists",
          },
          { slotId: issue.slotId },
        );
      default:
        return "";
    }
  };

  return (
    <Alert tone={tone}>
      <Rows spacing="1u">
        <Text size="small" variant="bold">
          {report.status === "valid" && (
            <FormattedMessage
              defaultMessage="Template matches this page."
              description="Validation result: everything matched"
            />
          )}
          {report.status === "needs_review" && (
            <FormattedMessage
              defaultMessage="Template loaded. Some mappings need review."
              description="Validation result: some issues"
            />
          )}
          {report.status === "invalid" && (
            <FormattedMessage
              defaultMessage="This page doesn't match the template well. Review the regions before using it."
              description="Validation result: major mismatch"
            />
          )}
        </Text>
        <Text size="small">
          <FormattedMessage
            defaultMessage="{matched} of {total} fields found with a strong match."
            description="Validation summary"
            values={{ matched: report.matched, total: report.total }}
          />
        </Text>
        {report.issues.slice(0, MAX_ISSUES_SHOWN).map((issue, i) => (
          <div key={i} className={styles.fieldRow}>
            <Text size="small">{describe(issue)}</Text>
            {(issue.type === "field_missing" ||
              issue.type === "field_weak") && (
              <Button
                variant="tertiary"
                size="small"
                onClick={() => onShowSlot(issue.slotId)}
              >
                {intl.formatMessage({
                  defaultMessage: "Show",
                  description:
                    "Button that opens the slot with a validation issue",
                })}
              </Button>
            )}
          </div>
        ))}
        {report.issues.length > MAX_ISSUES_SHOWN && (
          <Text size="small">
            <FormattedMessage
              defaultMessage="…and {count} more."
              description="More validation issues than shown"
              values={{ count: report.issues.length - MAX_ISSUES_SHOWN }}
            />
          </Text>
        )}
      </Rows>
    </Alert>
  );
};

const TemplateCard = ({
  template,
  ws,
  isActive,
  onLoaded,
  onExport,
}: {
  template: FlyerTemplate;
  ws: FlyerWorkspace;
  isActive: boolean;
  onLoaded(): void;
  onExport(): void;
}) => {
  const intl = useIntl();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const firstPage = template.pages[0];
  return (
    <Box
      padding="1.5u"
      background={isActive ? "neutral" : "neutralSubtle"}
      borderRadius="standard"
    >
      <Rows spacing="1u">
        <Text variant="bold">
          {template.name || template.variant || template.id}
        </Text>
        <Text size="small" tone="tertiary">
          {[
            template.variant,
            intl.formatMessage(
              {
                defaultMessage:
                  "{count, plural, one {# region} other {# regions}}",
                description: "Number of product regions",
              },
              { count: firstPage?.regions.length ?? 0 },
            ),
            intl.formatMessage(
              {
                defaultMessage:
                  "{count, plural, one {# field} other {# fields}}",
                description: "Number of mapped fields in a template",
              },
              { count: fieldCount(template) },
            ),
            intl.formatMessage(
              {
                defaultMessage: "updated {date, date, medium}",
                description: "When a template was last saved",
              },
              { date: new Date(template.updatedAt) },
            ),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        {template.notes && <Text size="small">{template.notes}</Text>}
        <div className={styles.toolbar}>
          <Button
            variant="secondary"
            size="small"
            disabled={!ws.snapshot}
            tooltipLabel={
              ws.snapshot
                ? undefined
                : intl.formatMessage({
                    defaultMessage: "Read the page first",
                    description: "Tooltip when a template can't be loaded yet",
                  })
            }
            onClick={() => {
              ws.loadTemplate(template.id);
              onLoaded();
            }}
          >
            {intl.formatMessage({
              defaultMessage: "Load and check",
              description:
                "Button that loads a template onto the current page and validates it",
            })}
          </Button>
          <Button variant="tertiary" size="small" onClick={onExport}>
            {intl.formatMessage({
              defaultMessage: "Export",
              description: "Button that shows one template as JSON",
            })}
          </Button>
          <Button
            variant="tertiary"
            size="small"
            onClick={() =>
              confirmDelete
                ? ws.deleteTemplate(template.id)
                : setConfirmDelete(true)
            }
          >
            {confirmDelete
              ? intl.formatMessage({
                  defaultMessage: "Confirm delete",
                  description: "Second click to delete a template",
                })
              : intl.formatMessage({
                  defaultMessage: "Delete",
                  description: "Button that deletes a template",
                })}
          </Button>
        </div>
      </Rows>
    </Box>
  );
};

export const TemplatesTab = ({
  ws,
  onShowSlot,
}: {
  ws: FlyerWorkspace;
  onShowSlot(slotId: string): void;
}) => {
  const intl = useIntl();
  const activeTemplate = ws.templates.find((t) => t.id === ws.active?.id);
  const [details, setDetails] = useState<TemplateDetails>({
    name: "",
    store: "",
    variant: "",
  });
  const [saved, setSaved] = useState<"new" | "updated" | undefined>();
  const [exportText, setExportText] = useState<string | undefined>();
  const [copied, setCopied] = useState<boolean | undefined>();
  const [importText, setImportText] = useState("");
  const [importResult, setImportResult] = useState<
    | { ok: true; added: number; updated: number }
    | { ok: false; errors: string[] }
    | undefined
  >();

  const canSave = ws.snapshot != null && ws.state.regions.length > 0;
  const set = (patch: Partial<TemplateDetails>) => {
    setDetails((d) => ({ ...d, ...patch }));
    setSaved(undefined);
  };

  const runImport = async (text: string) => {
    setImportResult(await ws.importTemplates(text));
  };

  const showExport = (ids?: string[]) => {
    setExportText(ws.exportJson(ids));
    setCopied(undefined);
  };

  const copy = async () => {
    if (!exportText) return;
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const byStore = new Map<string, FlyerTemplate[]>();
  for (const t of [...ws.templates].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  )) {
    const list = byStore.get(t.store) ?? [];
    list.push(t);
    byStore.set(t.store, list);
  }

  const textField = (
    label: string,
    key: "name" | "store" | "variant",
    placeholder: string,
  ) => (
    <FormField
      label={label}
      value={details[key]}
      control={(p) => (
        <TextInput
          {...p}
          value={details[key]}
          placeholder={placeholder}
          onChange={(v) => set({ [key]: v })}
        />
      )}
    />
  );

  return (
    <Rows spacing="3u">
      <PageStatus ws={ws} />

      {!ws.persistentStorage && (
        <Alert tone="warn">
          <FormattedMessage
            defaultMessage="This browser doesn't allow the app to store templates, so they last only until the app closes. Export them as JSON to keep them."
            description="Shown when localStorage is unavailable"
          />
        </Alert>
      )}

      {ws.active && activeTemplate && (
        <Rows spacing="1u">
          <Title size="small">
            <FormattedMessage
              defaultMessage="Loaded: {name}"
              description="Heading for the template currently loaded in the mapper"
              values={{ name: activeTemplate.name || activeTemplate.id }}
            />
          </Title>
          <ValidationReportView
            report={ws.active.report}
            ws={ws}
            onShowSlot={onShowSlot}
          />
        </Rows>
      )}

      <Rows spacing="1.5u">
        <Title size="small">
          <FormattedMessage
            defaultMessage="Save this mapping"
            description="Heading of the save template form"
          />
        </Title>
        {!canSave && (
          <Text size="small" tone="tertiary">
            <FormattedMessage
              defaultMessage="Read the page and draw at least one region in the Grid Mapper to save a template."
              description="Shown when there's nothing to save yet"
            />
          </Text>
        )}
        {textField(
          intl.formatMessage({
            defaultMessage: "Template name",
            description: "Label for the template name input",
          }),
          "name",
          intl.formatMessage({
            defaultMessage: "e.g. Weekly flyer – page 1",
            description: "Placeholder for template name",
          }),
        )}
        {textField(
          intl.formatMessage({
            defaultMessage: "Store",
            description: "Label for the store/location of a template",
          }),
          "store",
          intl.formatMessage({
            defaultMessage: "e.g. Calgary",
            description: "Placeholder for store input",
          }),
        )}
        {textField(
          intl.formatMessage({
            defaultMessage: "Variant or season",
            description:
              "Label for the seasonal or layout variant of a template",
          }),
          "variant",
          intl.formatMessage({
            defaultMessage: "e.g. Christmas, Lunar New Year, Standard",
            description: "Placeholder for variant input",
          }),
        )}
        <FormField
          label={intl.formatMessage({
            defaultMessage: "Notes",
            description: "Label for template notes",
          })}
          labelMarker="optional"
          value={details.notes ?? ""}
          control={(p) => (
            <MultilineInput
              {...p}
              minRows={2}
              value={details.notes ?? ""}
              onChange={(notes) => set({ notes })}
            />
          )}
        />
        <Button
          variant="primary"
          stretch
          disabled={!canSave || !details.name.trim()}
          onClick={async () => {
            await ws.saveNewTemplate(details);
            setSaved("new");
          }}
        >
          {intl.formatMessage({
            defaultMessage: "Save as new template",
            description:
              "Button that saves the current mapping as a new template",
          })}
        </Button>
        {activeTemplate && (
          <Button
            variant="secondary"
            stretch
            disabled={!canSave}
            onClick={async () => {
              await ws.updateTemplate(activeTemplate.id, {
                name: details.name.trim() || activeTemplate.name,
                store: details.store.trim() || activeTemplate.store,
                variant: details.variant.trim() || activeTemplate.variant,
                notes: details.notes ?? activeTemplate.notes,
              });
              setSaved("updated");
            }}
          >
            {intl.formatMessage(
              {
                defaultMessage: "Update “{name}”",
                description:
                  "Button that overwrites the loaded template with the current mapping",
              },
              { name: activeTemplate.name || activeTemplate.id },
            )}
          </Button>
        )}
        {saved && (
          <Alert tone="positive" onDismiss={() => setSaved(undefined)}>
            {saved === "new" ? (
              <FormattedMessage
                defaultMessage="Template saved."
                description="Confirmation after saving a new template"
              />
            ) : (
              <FormattedMessage
                defaultMessage="Template updated."
                description="Confirmation after updating a template"
              />
            )}
          </Alert>
        )}
        <Button variant="tertiary" onClick={ws.startNewMapping}>
          {intl.formatMessage({
            defaultMessage: "Start a new mapping",
            description:
              "Button that clears regions and mappings to start over",
          })}
        </Button>
      </Rows>

      <Rows spacing="1.5u">
        <Title size="small">
          <FormattedMessage
            defaultMessage="Saved templates ({count})"
            description="Heading of the saved templates list"
            values={{ count: ws.templates.length }}
          />
        </Title>
        {ws.templates.length === 0 && (
          <Text size="small" tone="tertiary">
            <FormattedMessage
              defaultMessage="No templates saved in this browser yet."
              description="Empty template list"
            />
          </Text>
        )}
        {[...byStore.entries()].map(([store, list]) => (
          <Rows key={store} spacing="1u">
            <Text size="small" variant="bold">
              {store ||
                intl.formatMessage({
                  defaultMessage: "No store",
                  description: "Group heading for templates without a store",
                })}
            </Text>
            {list.map((t) => (
              <TemplateCard
                key={t.id}
                template={t}
                ws={ws}
                isActive={t.id === ws.active?.id}
                onLoaded={() =>
                  setDetails({
                    name: t.name,
                    store: t.store,
                    variant: t.variant,
                    notes: t.notes,
                  })
                }
                onExport={() => showExport([t.id])}
              />
            ))}
          </Rows>
        ))}
      </Rows>

      <Rows spacing="1.5u">
        <Title size="small">
          <FormattedMessage
            defaultMessage="Import and export"
            description="Heading of the JSON import/export section"
          />
        </Title>
        <Button
          variant="secondary"
          stretch
          disabled={ws.templates.length === 0}
          onClick={() => showExport()}
        >
          {intl.formatMessage({
            defaultMessage: "Export all templates as JSON",
            description: "Button that shows all templates as JSON",
          })}
        </Button>
        {exportText && (
          <Rows spacing="1u">
            <MultilineInput
              value={exportText}
              readOnly
              minRows={4}
              maxRows={10}
            />
            <Button variant="secondary" onClick={copy}>
              {intl.formatMessage({
                defaultMessage: "Copy JSON",
                description: "Button that copies the exported JSON",
              })}
            </Button>
            {copied === true && (
              <Text size="small" tone="tertiary">
                <FormattedMessage
                  defaultMessage="Copied. Paste it into a .json file to keep it."
                  description="Shown after copying JSON"
                />
              </Text>
            )}
            {copied === false && (
              <Text size="small" tone="tertiary">
                <FormattedMessage
                  defaultMessage="Copying isn't allowed here. Select the text above and copy it with Ctrl+C."
                  description="Shown when the clipboard can't be used"
                />
              </Text>
            )}
          </Rows>
        )}
        <FileInput
          accept={[".json", "application/json"]}
          stretchButton
          onDropAcceptedFiles={async (files) => {
            const file = files[0];
            if (file) await runImport(await file.text());
          }}
        />
        <FormField
          label={intl.formatMessage({
            defaultMessage: "Or paste JSON",
            description: "Label for pasting template JSON",
          })}
          value={importText}
          control={(p) => (
            <MultilineInput
              {...p}
              minRows={3}
              value={importText}
              onChange={setImportText}
            />
          )}
        />
        <Button
          variant="secondary"
          disabled={!importText.trim()}
          onClick={() => runImport(importText)}
        >
          {intl.formatMessage({
            defaultMessage: "Import pasted JSON",
            description: "Button that imports pasted template JSON",
          })}
        </Button>
        {importResult?.ok === true && (
          <Alert tone="positive" onDismiss={() => setImportResult(undefined)}>
            <FormattedMessage
              defaultMessage="Imported: {added} added, {updated} updated."
              description="Result of a successful template import"
              values={{
                added: importResult.added,
                updated: importResult.updated,
              }}
            />
          </Alert>
        )}
        {importResult?.ok === false && (
          <Alert tone="critical" onDismiss={() => setImportResult(undefined)}>
            <Rows spacing="0.5u">
              <Text size="small">
                <FormattedMessage
                  defaultMessage="Nothing was imported:"
                  description="Heading of import errors"
                />
              </Text>
              {importResult.errors.slice(0, 8).map((e) => (
                <Text key={e} size="small">
                  {e}
                </Text>
              ))}
            </Rows>
          </Alert>
        )}
      </Rows>
    </Rows>
  );
};
