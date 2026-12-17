import type { Box } from "./geometry";
import type { Region } from "./grid";
import {
  cellKey,
  moveRegion,
  parseSlotId,
  pruneOverrides,
  regionSlots,
  sanitizeRegion,
} from "./grid";
import type { RoleSuggestion, SuggestionReason } from "./role_suggestion";
import type { FieldRole } from "./roles";
import { DEFAULT_LOCATION_KEYWORDS } from "./text_patterns";

export type AssignmentStatus =
  /** Proposed by the app; not yet checked by a person. */
  | "suggested"
  /** Checked or chosen by a person. */
  | "confirmed"
  /** Restored from a template but the match is weak: check it. */
  | "review";

export type FieldAssignment = {
  /** Key in the current snapshot (not stable across sessions). */
  elementKey: string;
  status: AssignmentStatus;
  confidence?: number;
  reasons?: SuggestionReason[];
  ambiguous?: boolean;
};

export type SlotAssignments = Partial<Record<FieldRole, FieldAssignment>>;

/** Everything the user is editing in the Grid Mapper. */
export type MapperState = {
  regions: Region[];
  assignments: Record<string, SlotAssignments>;
  locationKeywords: string[];
  /** Used to name and number new regions. */
  regionCounter: number;
};

export const initialMapperState: MapperState = {
  regions: [],
  assignments: {},
  locationKeywords: [...DEFAULT_LOCATION_KEYWORDS],
  regionCounter: 0,
};

export type MapperAction =
  | { type: "addRegion"; box: Box; rows?: number; columns?: number }
  | {
      type: "updateRegion";
      regionId: string;
      patch: Partial<Omit<Region, "id" | "box">>;
    }
  | { type: "moveRegion"; regionId: string; box: Box }
  | { type: "removeRegion"; regionId: string }
  | { type: "setSlotBox"; slotId: string; box: Box }
  | { type: "resetSlot"; slotId: string }
  | { type: "setSlotDisabled"; slotId: string; disabled: boolean }
  | { type: "assign"; slotId: string; role: FieldRole; elementKey: string }
  | { type: "unassign"; slotId: string; role: FieldRole }
  | { type: "confirm"; slotId: string; role: FieldRole }
  | { type: "confirmSlot"; slotId: string }
  | {
      type: "applySuggestions";
      suggestions: Record<string, RoleSuggestion[]>;
    }
  | { type: "setAssignments"; slotId: string; assignments: SlotAssignments }
  | { type: "setLocationKeywords"; keywords: string[] }
  | { type: "load"; state: MapperState }
  | { type: "reset" };

function withoutSlots(
  assignments: Record<string, SlotAssignments>,
  keep: (slotId: string) => boolean,
) {
  return Object.fromEntries(
    Object.entries(assignments).filter(([id]) => keep(id)),
  );
}

function updateRegionById(
  state: MapperState,
  regionId: string,
  update: (r: Region) => Region,
): MapperState {
  return {
    ...state,
    regions: state.regions.map((r) => (r.id === regionId ? update(r) : r)),
  };
}

function updateOverride(
  state: MapperState,
  slotId: string,
  update: (
    o: Region["slotOverrides"][string] | undefined,
  ) => Region["slotOverrides"][string] | undefined,
): MapperState {
  const parsed = parseSlotId(slotId);
  if (!parsed) return state;
  const key = cellKey(parsed.row, parsed.column);
  return updateRegionById(state, parsed.regionId, (r) => {
    const next = update(r.slotOverrides[key]);
    const slotOverrides = Object.fromEntries(
      Object.entries(r.slotOverrides).filter(([k]) => k !== key),
    );
    if (next && (next.box || next.disabled)) {
      slotOverrides[key] = next;
    }
    return { ...r, slotOverrides };
  });
}

/** Fields of a slot that pass `keep`. */
function keepFields(
  fields: SlotAssignments,
  keep: (role: FieldRole, f: FieldAssignment) => boolean,
): SlotAssignments {
  const out: SlotAssignments = {};
  for (const [role, f] of Object.entries(fields)) {
    if (f && keep(role as FieldRole, f)) out[role as FieldRole] = f;
  }
  return out;
}

function setField(
  state: MapperState,
  slotId: string,
  update: (fields: SlotAssignments) => SlotAssignments,
): MapperState {
  return {
    ...state,
    assignments: {
      ...state.assignments,
      [slotId]: update({ ...(state.assignments[slotId] ?? {}) }),
    },
  };
}

export function mapperReducer(
  state: MapperState,
  action: MapperAction,
): MapperState {
  switch (action.type) {
    case "addRegion": {
      const n = state.regionCounter + 1;
      const region = sanitizeRegion({
        id: `r${n}`,
        name: "",
        box: action.box,
        rows: action.rows ?? 2,
        columns: action.columns ?? 2,
        gapX: 0,
        gapY: 0,
        order: "rows",
        slotOverrides: {},
      });
      return {
        ...state,
        regions: [...state.regions, region],
        regionCounter: n,
      };
    }

    case "updateRegion": {
      const next = updateRegionById(state, action.regionId, (r) =>
        pruneOverrides({ ...r, ...action.patch }),
      );
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return state;
      const valid = new Set(regionSlots(region).map((s) => s.id));
      return {
        ...next,
        assignments: withoutSlots(
          next.assignments,
          (id) => !id.startsWith(`${region.id}:`) || valid.has(id),
        ),
      };
    }

    case "moveRegion":
      return updateRegionById(state, action.regionId, (r) =>
        moveRegion(r, action.box),
      );

    case "removeRegion":
      return {
        ...state,
        regions: state.regions.filter((r) => r.id !== action.regionId),
        assignments: withoutSlots(
          state.assignments,
          (id) => !id.startsWith(`${action.regionId}:`),
        ),
      };

    case "setSlotBox":
      return updateOverride(state, action.slotId, (o) => ({
        ...o,
        box: action.box,
      }));

    case "resetSlot":
      return updateOverride(state, action.slotId, (o) => ({
        ...o,
        box: undefined,
      }));

    case "setSlotDisabled":
      return updateOverride(state, action.slotId, (o) => ({
        ...o,
        disabled: action.disabled || undefined,
      }));

    case "assign":
      return setField(state, action.slotId, (fields) => ({
        // One element can only fill one field in a slot.
        ...keepFields(fields, (_, f) => f.elementKey !== action.elementKey),
        [action.role]: { elementKey: action.elementKey, status: "confirmed" },
      }));

    case "unassign":
      return setField(state, action.slotId, (fields) =>
        keepFields(fields, (role) => role !== action.role),
      );

    case "confirm":
      return setField(state, action.slotId, (fields) => {
        const f = fields[action.role];
        if (f) fields[action.role] = { ...f, status: "confirmed" };
        return fields;
      });

    case "confirmSlot":
      return setField(state, action.slotId, (fields) => {
        for (const [role, f] of Object.entries(fields)) {
          if (f) fields[role as FieldRole] = { ...f, status: "confirmed" };
        }
        return fields;
      });

    case "applySuggestions": {
      // Suggestions never replace what a person has confirmed.
      let next = state;
      for (const [slotId, suggestions] of Object.entries(action.suggestions)) {
        next = setField(next, slotId, (fields) => {
          const confirmedKeys = new Set(
            Object.values(fields)
              .filter((f) => f?.status === "confirmed")
              .map((f) => f?.elementKey),
          );
          const kept = keepFields(fields, (_, f) => f.status === "confirmed");
          for (const s of suggestions) {
            if (kept[s.role] || confirmedKeys.has(s.elementKey)) continue;
            kept[s.role] = {
              elementKey: s.elementKey,
              status: "suggested",
              confidence: s.confidence,
              reasons: s.reasons,
              ambiguous: s.ambiguous,
            };
          }
          return kept;
        });
      }
      return next;
    }

    case "setAssignments":
      return {
        ...state,
        assignments: {
          ...state.assignments,
          [action.slotId]: action.assignments,
        },
      };

    case "setLocationKeywords":
      return { ...state, locationKeywords: action.keywords };

    case "load":
      return action.state;

    case "reset":
      return initialMapperState;

    default:
      return state;
  }
}
