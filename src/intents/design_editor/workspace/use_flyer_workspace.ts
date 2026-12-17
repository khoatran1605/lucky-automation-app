import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { readCurrentPage } from "src/canva/read_page";
import type { PageDetection } from "src/domain/detection";
import { detectSlotElements } from "src/domain/detection";
import type { Slot } from "src/domain/grid";
import { computeSlots } from "src/domain/grid";
import type { MapperAction, MapperState } from "src/domain/mapper_state";
import { initialMapperState, mapperReducer } from "src/domain/mapper_state";
import type { PageSnapshot } from "src/domain/page_snapshot";
import { suggestRolesForLayout } from "src/domain/role_suggestion";
import type { FlyerTemplate } from "src/domain/template";
import { exportTemplates, parseTemplates } from "src/domain/template";
import type { ValidationReport } from "src/domain/template_mapping";
import {
  copySlotLayout,
  createTemplate,
  restorePageTemplate,
  toPageTemplate,
} from "src/domain/template_mapping";
import { createTemplateStore } from "src/storage/template_store";

export type PageReadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; snapshot: PageSnapshot }
  | { status: "unsupported" }
  | { status: "error"; message: string };

export type MapperMode = "regions" | "slots" | "map";

export type UiSelection = {
  mode: MapperMode;
  regionId?: string;
  slotId?: string;
  elementKey?: string;
};

export type ActiveTemplate = {
  id: string;
  report: ValidationReport;
};

export type TemplateDetails = {
  name: string;
  store: string;
  variant: string;
  notes?: string;
};

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

/**
 * State shared by the Grid Mapper and Templates tabs: the page snapshot, the
 * regions and field mappings being edited, saved templates, and what's
 * selected. All Canva access is read-only.
 */
export function useFlyerWorkspace() {
  const [page, setPage] = useState<PageReadState>({ status: "idle" });
  const [state, dispatch] = useReducer(mapperReducer, initialMapperState);
  const [ui, setUi] = useState<UiSelection>({ mode: "regions" });
  const store = useMemo(() => createTemplateStore(), []);
  const [templates, setTemplates] = useState<FlyerTemplate[]>([]);
  const [active, setActive] = useState<ActiveTemplate | undefined>();
  /** Report from re-reading the page while a mapping was in progress. */
  const [refreshReport, setRefreshReport] = useState<
    ValidationReport | undefined
  >();

  const snapshot = page.status === "ready" ? page.snapshot : undefined;
  const slots: Slot[] = useMemo(
    () => computeSlots(state.regions),
    [state.regions],
  );
  const detection: PageDetection | undefined = useMemo(
    () => (snapshot ? detectSlotElements(snapshot, slots) : undefined),
    [snapshot, slots],
  );

  const reloadTemplates = useCallback(async () => {
    setTemplates(await store.list());
  }, [store]);

  useEffect(() => {
    reloadTemplates();
  }, [reloadTemplates]);

  const act = useCallback((action: MapperAction) => dispatch(action), []);

  /**
   * Reads (or re-reads) the current page. If regions or mappings exist, they
   * are carried over by fingerprint, because element keys from the previous
   * read may no longer point at the same elements.
   */
  const readPage = useCallback(async () => {
    const previous = snapshot;
    const carryOver =
      previous &&
      (state.regions.length > 0 || Object.keys(state.assignments).length > 0)
        ? toPageTemplate(state, previous)
        : undefined;
    setPage({ status: "loading" });
    try {
      const result = await readCurrentPage();
      if (result.status === "unsupported_page") {
        setPage({ status: "unsupported" });
        return;
      }
      if (carryOver) {
        const restored = restorePageTemplate(
          carryOver,
          result.snapshot,
          state.locationKeywords,
        );
        dispatch({
          type: "load",
          state: { ...restored.state, regionCounter: state.regionCounter },
        });
        setRefreshReport(
          restored.report.status === "valid" ? undefined : restored.report,
        );
      }
      setUi((u) => ({ ...u, elementKey: undefined }));
      setPage({ status: "ready", snapshot: result.snapshot });
    } catch (e) {
      setPage({ status: "error", message: errorMessage(e) });
    }
  }, [snapshot, state]);

  /** Suggests fields for the given slots, region by region (shared layouts). */
  const suggest = useCallback(
    (slotIds: readonly string[]) => {
      if (!snapshot || !detection) return;
      const wanted = new Set(slotIds);
      const byRegion = new Map<string, (typeof detection.slots)[string][]>();
      for (const slot of slots) {
        const d = detection.slots[slot.id];
        if (!d) continue;
        const list = byRegion.get(slot.regionId) ?? [];
        list.push(d);
        byRegion.set(slot.regionId, list);
      }
      const suggestions: Parameters<typeof mapperReducer>[1] & {
        type: "applySuggestions";
      } = {
        type: "applySuggestions",
        suggestions: {},
      };
      for (const list of byRegion.values()) {
        const result = suggestRolesForLayout(snapshot, list, {
          locationKeywords: state.locationKeywords,
        });
        for (const [id, s] of Object.entries(result)) {
          if (wanted.has(id)) suggestions.suggestions[id] = s;
        }
      }
      dispatch(suggestions);
    },
    [snapshot, detection, slots, state.locationKeywords],
  );

  const copyLayout = useCallback(
    (sourceSlotId: string, targetSlotIds: readonly string[]) => {
      if (!snapshot || !detection) return 0;
      const result = copySlotLayout(
        sourceSlotId,
        targetSlotIds,
        state,
        snapshot,
        detection,
      );
      for (const [slotId, assignments] of Object.entries(result)) {
        dispatch({ type: "setAssignments", slotId, assignments });
      }
      return Object.keys(result).length;
    },
    [snapshot, detection, state],
  );

  const saveNewTemplate = useCallback(
    async (details: TemplateDetails) => {
      if (!snapshot) return undefined;
      const template = createTemplate(details, state, snapshot);
      await store.save(template);
      await reloadTemplates();
      setActive({
        id: template.id,
        report: { status: "valid", issues: [], matched: 0, total: 0 },
      });
      return template;
    },
    [snapshot, state, store, reloadTemplates],
  );

  const updateTemplate = useCallback(
    async (id: string, details: TemplateDetails) => {
      const existing = templates.find((t) => t.id === id);
      if (!snapshot || !existing) return;
      const updated: FlyerTemplate = {
        ...existing,
        ...details,
        updatedAt: new Date().toISOString(),
        settings: { locationKeywords: state.locationKeywords },
        pages: [toPageTemplate(state, snapshot), ...existing.pages.slice(1)],
      };
      await store.save(updated);
      await reloadTemplates();
    },
    [snapshot, state, store, templates, reloadTemplates],
  );

  /** Loads a template onto the current page and validates it. */
  const loadTemplate = useCallback(
    (id: string) => {
      const template = templates.find((t) => t.id === id);
      const firstPage = template?.pages[0];
      if (!snapshot || !template || !firstPage) return undefined;
      const keywords = template.settings.locationKeywords.length
        ? template.settings.locationKeywords
        : initialMapperState.locationKeywords;
      const { state: restored, report } = restorePageTemplate(
        firstPage,
        snapshot,
        keywords,
      );
      dispatch({ type: "load", state: restored });
      setActive({ id, report });
      setRefreshReport(undefined);
      setUi({ mode: "map" });
      return report;
    },
    [snapshot, templates],
  );

  const deleteTemplate = useCallback(
    async (id: string) => {
      await store.remove(id);
      if (active?.id === id) setActive(undefined);
      await reloadTemplates();
    },
    [store, active, reloadTemplates],
  );

  /** Imports templates from JSON. Same id = update; otherwise added. */
  const importTemplates = useCallback(
    async (text: string) => {
      const parsed = parseTemplates(text);
      if (!parsed.ok) return parsed;
      const existing = new Set(templates.map((t) => t.id));
      for (const t of parsed.templates) await store.save(t);
      await reloadTemplates();
      const updated = parsed.templates.filter((t) => existing.has(t.id)).length;
      return {
        ok: true as const,
        added: parsed.templates.length - updated,
        updated,
      };
    },
    [store, templates, reloadTemplates],
  );

  const exportJson = useCallback(
    (ids?: readonly string[]) =>
      exportTemplates(
        ids ? templates.filter((t) => ids.includes(t.id)) : templates,
      ),
    [templates],
  );

  const startNewMapping = useCallback(() => {
    dispatch({
      type: "load",
      state: {
        ...initialMapperState,
        locationKeywords: state.locationKeywords,
      },
    });
    setActive(undefined);
    setRefreshReport(undefined);
    setUi({ mode: "regions" });
  }, [state.locationKeywords]);

  return {
    page,
    snapshot,
    state: state as MapperState,
    slots,
    detection,
    ui,
    setUi,
    act,
    readPage,
    suggest,
    copyLayout,
    templates,
    persistentStorage: store.persistent,
    active,
    refreshReport,
    dismissRefreshReport: () => setRefreshReport(undefined),
    saveNewTemplate,
    updateTemplate,
    loadTemplate,
    deleteTemplate,
    importTemplates,
    exportJson,
    startNewMapping,
  };
}

export type FlyerWorkspace = ReturnType<typeof useFlyerWorkspace>;
