import type { Box } from "./geometry";

/** A rectangular area of the page that is divided into product slots. */
export type Region = {
  id: string;
  name: string;
  /** Page coordinates. */
  box: Box;
  rows: number;
  columns: number;
  /** Horizontal gap between columns, in page pixels. */
  gapX: number;
  /** Vertical gap between rows, in page pixels. */
  gapY: number;
  /** Numbering order inside the region. */
  order: "rows" | "columns";
  /** Per-slot adjustments, keyed by `cellKey(row, column)`. */
  slotOverrides: Record<string, SlotOverride>;
};

export type SlotOverride = {
  /** Replaces the computed cell box (page coordinates). */
  box?: Box;
  /** Disabled slots are skipped: not numbered, not detected, not mapped. */
  disabled?: boolean;
};

export type Slot = {
  /** Stable while the region keeps its id: `${regionId}:${row}-${column}`. */
  id: string;
  regionId: string;
  row: number;
  column: number;
  /** 1-based number across all regions; undefined for disabled slots. */
  number?: number;
  box: Box;
  disabled: boolean;
  /** True if the box was adjusted by hand. */
  adjusted: boolean;
};

export const MAX_ROWS = 20;
export const MAX_COLUMNS = 20;

export const cellKey = (row: number, column: number) => `${row}-${column}`;
export const slotId = (regionId: string, row: number, column: number) =>
  `${regionId}:${cellKey(row, column)}`;

export function parseSlotId(
  id: string,
): { regionId: string; row: number; column: number } | undefined {
  const match = /^(.+):(\d+)-(\d+)$/.exec(id);
  if (!match || match[1] == null || match[2] == null || match[3] == null) {
    return undefined;
  }
  return {
    regionId: match[1],
    row: Number(match[2]),
    column: Number(match[3]),
  };
}

const clampInt = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min)));

/** Normalises user input so the grid can always be computed. */
export function sanitizeRegion(region: Region): Region {
  const rows = clampInt(region.rows, 1, MAX_ROWS);
  const columns = clampInt(region.columns, 1, MAX_COLUMNS);
  const maxGapX = columns > 1 ? region.box.width / (columns - 1) : 0;
  const maxGapY = rows > 1 ? region.box.height / (rows - 1) : 0;
  const gap = (g: number, max: number) =>
    Math.min(Math.max(0, Number.isFinite(g) ? g : 0), max * 0.9);
  return {
    ...region,
    rows,
    columns,
    gapX: gap(region.gapX, maxGapX),
    gapY: gap(region.gapY, maxGapY),
  };
}

/** The computed (unadjusted) cell box for a row and column. */
export function cellBox(region: Region, row: number, column: number): Box {
  const r = sanitizeRegion(region);
  const cellWidth = (r.box.width - r.gapX * (r.columns - 1)) / r.columns;
  const cellHeight = (r.box.height - r.gapY * (r.rows - 1)) / r.rows;
  return {
    left: r.box.left + column * (cellWidth + r.gapX),
    top: r.box.top + row * (cellHeight + r.gapY),
    width: cellWidth,
    height: cellHeight,
  };
}

/** Slots of one region in numbering order, without global numbers. */
export function regionSlots(region: Region): Slot[] {
  const r = sanitizeRegion(region);
  const cells: { row: number; column: number }[] = [];
  if (r.order === "columns") {
    for (let column = 0; column < r.columns; column++) {
      for (let row = 0; row < r.rows; row++) cells.push({ row, column });
    }
  } else {
    for (let row = 0; row < r.rows; row++) {
      for (let column = 0; column < r.columns; column++) {
        cells.push({ row, column });
      }
    }
  }

  return cells.map(({ row, column }) => {
    const override = r.slotOverrides[cellKey(row, column)];
    return {
      id: slotId(r.id, row, column),
      regionId: r.id,
      row,
      column,
      box: override?.box ?? cellBox(r, row, column),
      disabled: override?.disabled ?? false,
      adjusted: override?.box != null,
    };
  });
}

/** All slots on the page, numbered 1..n across regions (disabled ones skipped). */
export function computeSlots(regions: readonly Region[]): Slot[] {
  let next = 1;
  return regions.flatMap((region) =>
    regionSlots(region).map((slot) =>
      slot.disabled ? slot : { ...slot, number: next++ },
    ),
  );
}

/** Moves and resizes a region, keeping slot adjustments in step with it. */
export function moveRegion(region: Region, box: Box): Region {
  const sx = region.box.width ? box.width / region.box.width : 1;
  const sy = region.box.height ? box.height / region.box.height : 1;
  const slotOverrides: Record<string, SlotOverride> = {};
  for (const [key, override] of Object.entries(region.slotOverrides)) {
    slotOverrides[key] = override.box
      ? {
          ...override,
          box: {
            left: box.left + (override.box.left - region.box.left) * sx,
            top: box.top + (override.box.top - region.box.top) * sy,
            width: override.box.width * sx,
            height: override.box.height * sy,
          },
        }
      : override;
  }
  return { ...region, box, slotOverrides };
}

/** Drops overrides for cells that no longer exist after rows/columns change. */
export function pruneOverrides(region: Region): Region {
  const r = sanitizeRegion(region);
  const slotOverrides: Record<string, SlotOverride> = {};
  for (const [key, override] of Object.entries(r.slotOverrides)) {
    const [row, column] = key.split("-").map(Number);
    if (row != null && column != null && row < r.rows && column < r.columns) {
      slotOverrides[key] = override;
    }
  }
  return { ...r, slotOverrides };
}
