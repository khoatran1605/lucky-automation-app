import { memo, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useIntl } from "react-intl";
import type { Box, Point } from "src/domain/geometry";
import {
  boxFromPoints,
  clampBox,
  containsPoint,
  area,
} from "src/domain/geometry";
import type { Region, Slot } from "src/domain/grid";
import type { PageElement, PageSnapshot } from "src/domain/page_snapshot";
import * as styles from "styles/components.css";
import type { MapperMode } from "../workspace/use_flyer_workspace";

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

type Target = { type: "region" | "slot"; id: string };

type Drag =
  | { kind: "create"; start: Point; box: Box }
  | { kind: "move"; target: Target; start: Point; origin: Box; box: Box }
  | { kind: "resize"; target: Target; handle: Handle; origin: Box; box: Box };

export type MiniaturePageProps = {
  snapshot: PageSnapshot;
  regions: readonly Region[];
  slots: readonly Slot[];
  mode: MapperMode;
  zoom: number;
  selectedRegionId?: string;
  selectedSlotId?: string;
  selectedElementKey?: string;
  /** Elements detected in the selected slot. */
  candidateKeys: ReadonlySet<string>;
  /** Elements mapped to a field anywhere on the page. */
  mappedKeys: ReadonlySet<string>;
  /** Elements that need review. */
  flaggedKeys: ReadonlySet<string>;
  /** Elements matching the current selection in the Canva editor. */
  selectionKeys: ReadonlySet<string>;
  onCreateRegion(box: Box): void;
  onChangeRegionBox(regionId: string, box: Box): void;
  onChangeSlotBox(slotId: string, box: Box): void;
  onSelectRegion(regionId: string | undefined): void;
  onSelectSlot(slotId: string | undefined): void;
  onSelectElement(elementKey: string): void;
};

/** Minimum region/slot size, in screen pixels. */
const MIN_SCREEN_SIZE = 12;
/** Pointer travel (screen px) below which a press counts as a click. */
const CLICK_TOLERANCE = 3;

function resizeBox(origin: Box, handle: Handle, p: Point, min: number): Box {
  let left = origin.left;
  let top = origin.top;
  let r = origin.left + origin.width;
  let b = origin.top + origin.height;
  if (handle.includes("w")) left = Math.min(p.x, r - min);
  if (handle.includes("e")) r = Math.max(p.x, left + min);
  if (handle.includes("n")) top = Math.min(p.y, b - min);
  if (handle.includes("s")) b = Math.max(p.y, top + min);
  return { left, top, width: r - left, height: b - top };
}

function handlePoint(box: Box, h: Handle): Point {
  const x = h.includes("w")
    ? box.left
    : h.includes("e")
      ? box.left + box.width
      : box.left + box.width / 2;
  const y = h.includes("n")
    ? box.top
    : h.includes("s")
      ? box.top + box.height
      : box.top + box.height / 2;
  return { x, y };
}

const points = (el: PageElement) =>
  el.corners.map((p) => `${p.x},${p.y}`).join(" ");

function elementClass(el: PageElement) {
  if (el.kind === "group") return styles.miniGroup;
  if (el.kind === "text") return styles.miniText;
  if (el.fills?.some((f) => f.kind === "image" || f.kind === "video"))
    return styles.miniImage;
  if (el.kind === "unsupported") return styles.miniUnsupported;
  return styles.miniShape;
}

/** The page's elements. Memoised: it only changes when the page is re-read. */
const ElementLayer = memo(function ElementLayer({
  snapshot,
}: {
  snapshot: PageSnapshot;
}) {
  return (
    <g>
      {snapshot.elements.map((el) => (
        <polygon
          key={el.key}
          points={points(el)}
          className={elementClass(el)}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </g>
  );
});

/**
 * A scaled-down drawing of the current page made from element geometry, with
 * product regions and slots on top. Coordinates inside the SVG are page
 * pixels (via viewBox), so no conversion is needed when drawing.
 */
export const MiniaturePage = (props: MiniaturePageProps) => {
  const { snapshot, regions, slots, mode, zoom } = props;
  const intl = useIntl();
  const frame = snapshot.frame;
  const svgRef = useRef<SVGSVGElement>(null);
  const [renderedWidth, setRenderedWidth] = useState(300);
  const [drag, setDrag] = useState<Drag | undefined>();
  const pressRef = useRef<
    { client: Point; hit: string | undefined } | undefined
  >(undefined);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const w = svg.getBoundingClientRect().width;
      if (w > 0) setRenderedWidth(w);
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  /** Page units per screen pixel. */
  const unit = frame.width / Math.max(renderedWidth, 1);
  const minSize = MIN_SCREEN_SIZE * unit;
  const handleSize = 9 * unit;

  const toPage = (e: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0)
      return { x: frame.left, y: frame.top };
    return {
      x: frame.left + ((e.clientX - rect.left) / rect.width) * frame.width,
      y: frame.top + ((e.clientY - rect.top) / rect.height) * frame.height,
    };
  };

  const boxOf = (t: Target): Box | undefined =>
    t.type === "region"
      ? regions.find((r) => r.id === t.id)?.box
      : slots.find((s) => s.id === t.id)?.box;

  const slotAt = (p: Point) =>
    slots
      .filter((s) => !s.disabled && containsPoint(s.box, p))
      .sort((a, b) => area(a.box) - area(b.box))[0];

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const hit =
      (e.target as Element).closest("[data-hit]")?.getAttribute("data-hit") ??
      undefined;
    const p = toPage(e);
    pressRef.current = { client: { x: e.clientX, y: e.clientY }, hit };
    svgRef.current?.setPointerCapture?.(e.pointerId);

    const [type, id, handle] = hit?.split("|") ?? [];
    if (type === "handle" && id) {
      const [targetType, targetId] = id.split("#");
      const target: Target = {
        type: targetType === "slot" ? "slot" : "region",
        id: targetId ?? "",
      };
      const origin = boxOf(target);
      if (origin)
        setDrag({
          kind: "resize",
          target,
          handle: handle as Handle,
          origin,
          box: origin,
        });
      return;
    }
    if (mode === "regions") {
      if (type === "region" && id) {
        props.onSelectRegion(id);
        const origin = boxOf({ type: "region", id });
        if (origin)
          setDrag({
            kind: "move",
            target: { type: "region", id },
            start: p,
            origin,
            box: origin,
          });
      } else {
        setDrag({ kind: "create", start: p, box: boxFromPoints(p, p) });
      }
      return;
    }
    if (mode === "slots" && type === "slot" && id) {
      props.onSelectSlot(id);
      const origin = boxOf({ type: "slot", id });
      if (origin)
        setDrag({
          kind: "move",
          target: { type: "slot", id },
          start: p,
          origin,
          box: origin,
        });
    }
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const p = toPage(e);
    if (drag.kind === "create") {
      setDrag({ ...drag, box: clampBox(boxFromPoints(drag.start, p), frame) });
    } else if (drag.kind === "move") {
      const moved = {
        ...drag.origin,
        left: drag.origin.left + p.x - drag.start.x,
        top: drag.origin.top + p.y - drag.start.y,
      };
      setDrag({ ...drag, box: clampBox(moved, frame) });
    } else {
      setDrag({
        ...drag,
        box: clampBox(resizeBox(drag.origin, drag.handle, p, minSize), frame),
      });
    }
  };

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const press = pressRef.current;
    pressRef.current = undefined;
    const current = drag;
    setDrag(undefined);
    const travelled = press
      ? Math.hypot(e.clientX - press.client.x, e.clientY - press.client.y)
      : 0;
    const isClick = travelled < CLICK_TOLERANCE;

    if (current && !isClick) {
      if (current.kind === "create") {
        if (current.box.width >= minSize && current.box.height >= minSize) {
          props.onCreateRegion(current.box);
        }
      } else if (current.target.type === "region") {
        props.onChangeRegionBox(current.target.id, current.box);
      } else {
        props.onChangeSlotBox(current.target.id, current.box);
      }
      return;
    }
    if (!isClick) return;

    // Clicks
    const [type, id] = press?.hit?.split("|") ?? [];
    if (mode === "regions" && type !== "region" && type !== "handle") {
      props.onSelectRegion(undefined);
    } else if (mode === "map") {
      if (type === "element" && id) {
        props.onSelectElement(id);
      } else {
        props.onSelectSlot(slotAt(toPage(e))?.id);
      }
    } else if (mode === "slots" && type !== "slot" && type !== "handle") {
      props.onSelectSlot(slotAt(toPage(e))?.id);
    }
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = e.shiftKey ? 10 : 1;
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const d = delta[e.key];
    if (!d) return;
    const target: Target | undefined =
      mode === "regions" && props.selectedRegionId
        ? { type: "region", id: props.selectedRegionId }
        : mode === "slots" && props.selectedSlotId
          ? { type: "slot", id: props.selectedSlotId }
          : undefined;
    const box = target && boxOf(target);
    if (!target || !box) return;
    e.preventDefault();
    const moved = clampBox(
      { ...box, left: box.left + d.x, top: box.top + d.y },
      frame,
    );
    if (target.type === "region") props.onChangeRegionBox(target.id, moved);
    else props.onChangeSlotBox(target.id, moved);
  };

  const previewBox = (t: Target, box: Box) =>
    drag &&
    drag.kind !== "create" &&
    drag.target.type === t.type &&
    drag.target.id === t.id
      ? drag.box
      : box;

  const selectedTarget: Target | undefined =
    mode === "regions" && props.selectedRegionId
      ? { type: "region", id: props.selectedRegionId }
      : mode === "slots" && props.selectedSlotId
        ? { type: "slot", id: props.selectedSlotId }
        : undefined;
  const selectedBox = selectedTarget && boxOf(selectedTarget);

  const highlight = (
    keys: ReadonlySet<string>,
    className: string | undefined,
  ) =>
    [...keys].map((key) => {
      const el = snapshot.byKey.get(key);
      return el ? (
        <polygon
          key={`${className}-${key}`}
          points={points(el)}
          className={className}
          vectorEffect="non-scaling-stroke"
        />
      ) : null;
    });

  const selectedElement = props.selectedElementKey
    ? snapshot.byKey.get(props.selectedElementKey)
    : undefined;

  return (
    <div className={styles.miniatureScroller}>
      <svg
        ref={svgRef}
        role="application"
        aria-label={intl.formatMessage({
          defaultMessage: "Miniature of the current page",
          description:
            "Accessible label of the page miniature where regions are drawn",
        })}
        tabIndex={0}
        viewBox={`${frame.left} ${frame.top} ${frame.width} ${frame.height}`}
        className={styles.miniature}
        style={{
          width: `${zoom * 100}%`,
          aspectRatio: `${frame.width} / ${frame.height}`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(undefined)}
        onKeyDown={onKeyDown}
      >
        <rect
          x={frame.left}
          y={frame.top}
          width={frame.width}
          height={frame.height}
          className={styles.miniPage}
        />
        <ElementLayer snapshot={snapshot} />
        {highlight(props.mappedKeys, styles.miniMapped)}

        {regions.map((region) => {
          const box = previewBox({ type: "region", id: region.id }, region.box);
          return (
            <rect
              key={region.id}
              data-hit={`region|${region.id}`}
              x={box.left}
              y={box.top}
              width={box.width}
              height={box.height}
              className={
                region.id === props.selectedRegionId && mode === "regions"
                  ? styles.miniRegionSelected
                  : styles.miniRegion
              }
              vectorEffect="non-scaling-stroke"
            />
          );
        })}

        {slots.map((slot) => {
          const box = previewBox({ type: "slot", id: slot.id }, slot.box);
          const selected =
            slot.id === props.selectedSlotId && mode !== "regions";
          return (
            <g
              key={slot.id}
              data-hit={`slot|${slot.id}`}
              className={mode === "regions" ? styles.noPointer : undefined}
            >
              <rect
                x={box.left}
                y={box.top}
                width={box.width}
                height={box.height}
                className={
                  slot.disabled
                    ? styles.miniSlotDisabled
                    : selected
                      ? styles.miniSlotSelected
                      : styles.miniSlot
                }
                vectorEffect="non-scaling-stroke"
              />
              {slot.number != null && (
                <text
                  x={box.left + 4 * unit}
                  y={box.top + 14 * unit}
                  fontSize={12 * unit}
                  className={styles.miniSlotNumber}
                >
                  {slot.number}
                </text>
              )}
            </g>
          );
        })}

        {mode === "map" && (
          <g>
            {[...props.candidateKeys].map((key) => {
              const el = snapshot.byKey.get(key);
              if (!el) return null;
              const flagged = props.flaggedKeys.has(key);
              return (
                <polygon
                  key={`c-${key}`}
                  data-hit={`element|${key}`}
                  points={points(el)}
                  className={
                    flagged ? styles.miniCandidateFlagged : styles.miniCandidate
                  }
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </g>
        )}
        {highlight(props.selectionKeys, styles.miniCanvaSelection)}
        {selectedElement && (
          <polygon
            points={points(selectedElement)}
            className={styles.miniElementSelected}
            vectorEffect="non-scaling-stroke"
          />
        )}

        {drag?.kind === "create" && (
          <rect
            x={drag.box.left}
            y={drag.box.top}
            width={drag.box.width}
            height={drag.box.height}
            className={styles.miniRegionDraft}
            vectorEffect="non-scaling-stroke"
          />
        )}

        {selectedTarget &&
          selectedBox &&
          HANDLES.map((h) => {
            const p = handlePoint(previewBox(selectedTarget, selectedBox), h);
            return (
              <rect
                key={h}
                data-hit={`handle|${selectedTarget.type}#${selectedTarget.id}|${h}`}
                x={p.x - handleSize / 2}
                y={p.y - handleSize / 2}
                width={handleSize}
                height={handleSize}
                className={styles.miniHandle}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
      </svg>
    </div>
  );
};
