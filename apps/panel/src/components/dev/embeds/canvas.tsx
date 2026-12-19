"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Minus, Plus } from "runeicons-react";
import { unplaceBox, placeBox, type DesignValues, type EmbedDesign } from "@sakutina/embed-design";
import { Button } from "@/components/ui/button";
import {
  boundsOf,
  guidesFor,
  locate,
  moveLayers,
  isLockedDeep,
  parentFrame,
  patchLayers,
  resizeBox,
  rotationFrom,
  round,
  selectableId,
  snapMove,
  snapResizePointer,
  snapTargets,
  withBox,
  worldBox,
  type Box,
  type Handle,
  type Snapped,
} from "@/lib/embeds/model";
import { BackgroundView, DesignView, type MediaResolver } from "./layer-view";
import { geist } from "./embed-font";

type View = Readonly<{ zoom: number; x: number; y: number }>;

type Gesture =
  | Readonly<{
      kind: "move";
      start: { x: number; y: number };
      original: EmbedDesign;
      ids: readonly string[];
      collapseTo: string | null;
      moved: boolean;
    }>
  | Readonly<{ kind: "resize"; handle: Handle; original: EmbedDesign; id: string; moved: boolean }>
  | Readonly<{ kind: "rotate"; original: EmbedDesign; id: string; moved: boolean }>
  | Readonly<{ kind: "marquee"; start: { x: number; y: number }; base: readonly string[] }>
  | Readonly<{ kind: "pan"; start: { x: number; y: number }; view: View }>;

const HANDLES: ReadonlyArray<Readonly<{ handle: Handle; x: number; y: number; cursor: string }>> = [
  { handle: "nw", x: 0, y: 0, cursor: "nwse-resize" },
  { handle: "n", x: 0.5, y: 0, cursor: "ns-resize" },
  { handle: "ne", x: 1, y: 0, cursor: "nesw-resize" },
  { handle: "e", x: 1, y: 0.5, cursor: "ew-resize" },
  { handle: "se", x: 1, y: 1, cursor: "nwse-resize" },
  { handle: "s", x: 0.5, y: 1, cursor: "ns-resize" },
  { handle: "sw", x: 0, y: 1, cursor: "nesw-resize" },
  { handle: "w", x: 0, y: 0.5, cursor: "ew-resize" },
];

const SNAP_PX = 6;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
/** Guide color, the same pink design tools use so it stands out from selection blue. */
const GUIDE = "#ff2d87";
const NO_GUIDES: Snapped = { guides: [], gaps: [] };

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
const trim = (value: number) => String(round(Math.round(value * 100) / 100));

export type ContextTarget = Readonly<{ layerId: string | null; point: Readonly<{ x: number; y: number }> | null }>;

export type CanvasProps = Readonly<{
  design: EmbedDesign;
  selection: readonly string[];
  /** The group being edited from the inside (double-click), or null at the top level. */
  scope: string | null;
  onSelect: (ids: readonly string[], scope?: string | null) => void;
  onScope: (scope: string | null) => void;
  /** `gesture: "start"` begins one undo step, `"continue"` updates it, `null` is an ordinary change. */
  onChange: (design: EmbedDesign, gesture: "start" | "continue") => void;
  /** Right-click: what is under the pointer, for the context menu. */
  onContextTarget: (target: ContextTarget) => void;
  values: DesignValues;
  /** Pictures of the previewed profile (avatar, server icon) by image variable; the catalogue's sample picture is the fallback. */
  imageUrls: Readonly<Record<string, string>>;
  media: MediaResolver;
  /** Picture drawn by the real engine; replaces the browser rendering while it is set. */
  engineImage: string | null;
  grid: number;
  showGrid: boolean;
  snap: boolean;
}>;

/** The drawing surface: zoom and pan, selection, groups, move, resize, rotate, smart guides and marquee. */
export function EmbedCanvas(props: CanvasProps) {
  const { design, selection, scope, engineImage } = props;
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [snapped, setSnapped] = useState<Snapped>(NO_GUIDES);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const latest = useRef({ props, view });
  const gesture = useRef<Gesture | null>(null);
  const space = useRef(false);
  const fitted = useRef(false);
  // Fingers currently down, to turn two of them into a pinch-zoom + pan.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; center: { x: number; y: number }; view: View } | null>(null);
  const [coarse, setCoarse] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const sync = () => setCoarse(query.matches);

    sync();
    query.addEventListener("change", sync);

    return () => query.removeEventListener("change", sync);
  }, []);

  useLayoutEffect(() => {
    latest.current = { props, view };
  });

  const fit = useCallback(() => {
    const element = viewport.current;

    if (!element) {
      return;
    }

    const { width, height } = element.getBoundingClientRect();
    const zoom = clampZoom(Math.min((width - 80) / design.width, (height - 80) / design.height));

    setView({ zoom, x: (width - design.width * zoom) / 2, y: (height - design.height * zoom) / 2 });
  }, [design.width, design.height]);

  // Fit once the viewport has a size (first paint), not on every edit: the user's zoom is theirs.
  useEffect(() => {
    const element = viewport.current;

    if (!element) {
      return;
    }

    const observer = new ResizeObserver(() => {
      if (!fitted.current && element.clientWidth > 0) {
        fitted.current = true;
        fit();
      }
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, [fit]);

  const zoomAt = useCallback((factor: number, around?: { x: number; y: number }) => {
    const element = viewport.current;

    if (!element) {
      return;
    }

    const rect = element.getBoundingClientRect();
    const point = around ?? { x: rect.width / 2, y: rect.height / 2 };

    setView((current) => {
      const zoom = clampZoom(current.zoom * factor);
      const ratio = zoom / current.zoom;

      return { zoom, x: point.x - (point.x - current.x) * ratio, y: point.y - (point.y - current.y) * ratio };
    });
  }, []);

  // Wheel: pans; with Ctrl/Cmd (or a trackpad pinch) zooms around the pointer. Must be a non-passive native listener.
  useEffect(() => {
    const element = viewport.current;

    if (!element) {
      return;
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();

      if (event.ctrlKey || event.metaKey) {
        zoomAt(Math.exp(-event.deltaY * 0.01), { x: event.clientX - rect.left, y: event.clientY - rect.top });
      } else {
        setView((current) => ({ ...current, x: current.x - event.deltaX, y: current.y - event.deltaY }));
      }
    };

    element.addEventListener("wheel", onWheel, { passive: false });

    return () => element.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const toCanvas = useCallback((event: { clientX: number; clientY: number }) => {
    const rect = viewport.current!.getBoundingClientRect();
    const { view: current } = latest.current;

    return { x: (event.clientX - rect.left - current.x) / current.zoom, y: (event.clientY - rect.top - current.y) / current.zoom };
  }, []);

  // Space held = pan with the left button, like design tools.
  useEffect(() => {
    const typing = (target: EventTarget | null) =>
      target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    const down = (event: KeyboardEvent) => {
      if (event.code === "Space" && !typing(event.target)) {
        space.current = true;
        event.preventDefault();
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        space.current = false;
      }
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);

    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const current = gesture.current;
      const { props: p } = latest.current;

      if (event.pointerType === "touch" && touches.current.has(event.pointerId)) {
        touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const start = pinch.current;
        const element = viewport.current;

        if (start && element && touches.current.size >= 2) {
          const [a, b] = [...touches.current.values()];
          const rect = element.getBoundingClientRect();
          const center = { x: (a!.x + b!.x) / 2 - rect.left, y: (a!.y + b!.y) / 2 - rect.top };
          const zoom = clampZoom((start.view.zoom * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / start.distance);
          const world = { x: (start.center.x - start.view.x) / start.view.zoom, y: (start.center.y - start.view.y) / start.view.zoom };

          setView({ zoom, x: center.x - world.x * zoom, y: center.y - world.y * zoom });

          return;
        }
      }

      if (!current) {
        return;
      }

      if (current.kind === "pan") {
        setView({
          ...current.view,
          x: current.view.x + event.clientX - current.start.x,
          y: current.view.y + event.clientY - current.start.y,
        });

        return;
      }

      const point = toCanvas(event);
      const zoom = latest.current.view.zoom;
      // Snapping is switched off by the toggle, or while Ctrl/Cmd is held during a move (Ctrl means "keep ratio" when resizing).
      const threshold = SNAP_PX / zoom;

      if (current.kind === "marquee") {
        const rect = {
          x: Math.min(current.start.x, point.x),
          y: Math.min(current.start.y, point.y),
          w: Math.abs(point.x - current.start.x),
          h: Math.abs(point.y - current.start.y),
        };
        const siblings = p.scope ? locate(p.design, p.scope)?.layer : null;
        const candidates = siblings && siblings.type === "group" ? siblings.children : p.design.layers;
        const hit = candidates
          .filter((layer) => layer.visible && !layer.locked)
          .filter((layer) => {
            const bounds = boundsOf([worldBox(p.design, layer.id)!])!;

            return bounds.x < rect.x + rect.w && bounds.x + bounds.w > rect.x && bounds.y < rect.y + rect.h && bounds.y + bounds.h > rect.y;
          })
          .map((layer) => layer.id);

        setMarquee(rect);
        p.onSelect([...new Set([...current.base, ...hit])]);

        return;
      }

      const mode = current.moved ? "continue" : "start";

      if (current.kind === "move") {
        const dx = point.x - current.start.x;
        const dy = point.y - current.start.y;

        if (!current.moved && Math.hypot(dx, dy) * zoom < 3) {
          return;
        }

        const moved = moveLayers(current.original, current.ids, dx, dy);
        const boxes = current.ids.flatMap((id) => {
          const box = worldBox(moved, id);

          return box ? [box] : [];
        });
        const bounds = boundsOf(boxes);
        const others = snapTargets(moved, current.ids);
        const useSnap = bounds && p.snap && !event.ctrlKey && !event.metaKey;
        const result = useSnap ? snapMove(bounds, others, p.design, { threshold, grid: event.altKey ? null : p.grid }) : null;

        setSnapped(result ?? NO_GUIDES);
        gesture.current = { ...current, moved: true };
        p.onChange(result ? moveLayers(current.original, current.ids, dx + result.dx, dy + result.dy) : moved, mode);

        return;
      }

      const found = locate(current.original, current.id);

      if (!found) {
        return;
      }

      gesture.current = { ...current, moved: true };

      const frame = parentFrame(current.original, current.id);
      const world: Box = placeBox(frame, found.layer);

      if (current.kind === "resize") {
        const unrotated = Math.abs(world.rotation) < 0.001;
        const others = snapTargets(current.original, [current.id]);
        const aim =
          p.snap && unrotated ? snapResizePointer(world, current.handle, point, others, p.design, { threshold, grid: p.grid }) : point;
        const next = resizeBox(world, current.handle, aim, {
          keepAspect: (event.shiftKey || event.ctrlKey || event.metaKey) && found.layer.type !== "text",
          fromCenter: event.altKey,
        });
        const local = unplaceBox(frame, next);

        setSnapped(p.snap && unrotated ? guidesFor(boundsOf([next])!, others, p.design) : NO_GUIDES);
        p.onChange(
          patchLayers(current.original, [current.id], (target) =>
            withBox(target, { x: round(local.x), y: round(local.y), w: round(local.w), h: round(local.h), rotation: target.rotation }),
          ),
          mode,
        );
      } else {
        const rotation = rotationFrom(world, point, event.shiftKey ? 15 : undefined);
        const local = round(((((rotation - frame.rotation + 180) % 360) + 360) % 360) - 180);

        p.onChange(
          patchLayers(current.original, [current.id], (target) => ({ ...target, rotation: local })),
          mode,
        );
      }
    };

    const up = (event: PointerEvent) => {
      const current = gesture.current;

      touches.current.delete(event.pointerId);

      if (touches.current.size < 2) {
        pinch.current = null;
      }

      if (current?.kind === "move" && !current.moved && current.collapseTo) {
        latest.current.props.onSelect([current.collapseTo]);
      }

      gesture.current = null;
      setSnapped(NO_GUIDES);
      setMarquee(null);
      setPanning(false);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);

    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [toCanvas]);

  function layerIdAt(event: { target: EventTarget }): string | null {
    return (event.target as HTMLElement).closest<HTMLElement>("[data-layer-id]")?.dataset.layerId ?? null;
  }

  function onViewportPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const layerId = layerIdAt(event);

    if (event.pointerType === "touch") {
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()];
        const rect = viewport.current!.getBoundingClientRect();

        pinch.current = {
          distance: Math.max(1, Math.hypot(a!.x - b!.x, a!.y - b!.y)),
          center: { x: (a!.x + b!.x) / 2 - rect.left, y: (a!.y + b!.y) / 2 - rect.top },
          view: latest.current.view,
        };
        gesture.current = null;
        setMarquee(null);
        setSnapped(NO_GUIDES);

        return;
      }
    }

    if (event.button === 1 || (event.button === 0 && space.current)) {
      event.preventDefault();
      gesture.current = { kind: "pan", start: { x: event.clientX, y: event.clientY }, view };
      setPanning(true);

      return;
    }

    if (event.button !== 0) {
      return;
    }

    if (layerId) {
      const target = selectableId(design, scope, layerId);
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;
      const selected = selection.includes(target.id);
      const ids = additive
        ? selected
          ? selection.filter((id) => id !== target.id)
          : [...selection, target.id]
        : selected
          ? selection
          : [target.id];

      props.onSelect(ids, target.scope);

      if (ids.includes(target.id)) {
        gesture.current = {
          kind: "move",
          start: toCanvas(event),
          original: design,
          ids,
          collapseTo: !additive && selected && selection.length > 1 ? target.id : null,
          moved: false,
        };
      }

      return;
    }

    if (event.pointerType === "touch") {
      // A finger on the empty background pans; a marquee needs a mouse.
      props.onSelect([]);
      gesture.current = { kind: "pan", start: { x: event.clientX, y: event.clientY }, view };
      setPanning(true);

      return;
    }

    const additive = event.shiftKey;

    if (!additive) {
      props.onSelect([]);
    }

    gesture.current = { kind: "marquee", start: toCanvas(event), base: additive ? selection : [] };
  }

  // Double-click on a group steps inside it and selects the child that was hit; elsewhere it does nothing.
  function onViewportDoubleClick(event: ReactPointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) {
    const layerId = layerIdAt(event);

    if (!layerId) {
      return;
    }

    const outer = selectableId(design, scope, layerId);
    const found = locate(design, outer.id);

    if (found?.layer.type === "group") {
      const inner = selectableId(design, found.layer.id, layerId);

      props.onSelect([inner.id], inner.scope);
    }
  }

  function onViewportContextMenu(event: React.MouseEvent<HTMLDivElement>) {
    const layerId = layerIdAt(event);
    const point = toCanvas(event);

    if (!layerId) {
      props.onContextTarget({ layerId: null, point });

      return;
    }

    const target = selectableId(design, scope, layerId);

    if (!selection.includes(target.id)) {
      props.onSelect([target.id], target.scope);
    }

    props.onContextTarget({ layerId: target.id, point });
  }

  const selected = selection.flatMap((id) => {
    const box = worldBox(design, id);

    return box ? [{ id, box }] : [];
  });
  const single = selected.length === 1 && !isLockedDeep(design, selected[0]!.id) ? selected[0]! : null;
  const singleLayer = single ? locate(design, single.id)!.layer : null;
  const scopeBox = scope ? worldBox(design, scope) : null;
  const unit = 1 / view.zoom;
  const gridOn = props.showGrid && props.grid * view.zoom >= 6;

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-muted/40">
      <div
        ref={viewport}
        data-testid="embed-viewport"
        className={`absolute inset-0 touch-none select-none ${panning ? "cursor-grabbing" : ""}`}
        style={{
          backgroundImage: "radial-gradient(circle, color-mix(in oklch, currentColor 14%, transparent) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
        onPointerDown={onViewportPointerDown}
        onDoubleClick={onViewportDoubleClick}
        onContextMenu={onViewportContextMenu}
      >
        <div
          className={`${geist.variable} absolute top-0 left-0 origin-top-left`}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, width: design.width, height: design.height }}
        >
          <div
            className="absolute inset-0 overflow-hidden shadow-[0_0_0_1px_var(--border),0_8px_40px_rgba(0,0,0,0.35)]"
            data-testid="embed-stage"
          >
            <BackgroundView design={design} media={props.media} />
            <div className="absolute inset-0" style={engineImage ? { opacity: 0 } : undefined}>
              <DesignView design={design} values={props.values} imageUrls={props.imageUrls} media={props.media} />
            </div>
            {engineImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- engine output (blob:), not an optimizable asset
              <img
                src={engineImage}
                alt="Engine preview"
                draggable={false}
                data-testid="engine-image"
                className="pointer-events-none absolute inset-0 size-full"
              />
            ) : null}
            {gridOn ? (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, rgba(128,128,128,.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(128,128,128,.22) 1px, transparent 1px)",
                  backgroundSize: `${props.grid}px ${props.grid}px`,
                }}
              />
            ) : null}
          </div>

          {scopeBox ? <Outline box={scopeBox} unit={unit} dashed /> : null}
          {selected.map(({ id, box }) => (
            <Outline key={id} box={box} unit={unit} primary={single?.id === id} />
          ))}

          {single && singleLayer ? (
            <Handles
              box={single.box}
              unit={unit}
              coarse={coarse}
              widthOnly={singleLayer.type === "text"}
              onResize={(handle) => (gesture.current = { kind: "resize", handle, original: design, id: single.id, moved: false })}
              onRotate={() => (gesture.current = { kind: "rotate", original: design, id: single.id, moved: false })}
            />
          ) : null}

          {snapped.guides.map((guide) => (
            <div
              key={`${guide.axis}${guide.at}`}
              data-testid="snap-guide"
              className="pointer-events-none absolute"
              style={{
                background: GUIDE,
                ...(guide.axis === "x"
                  ? { left: guide.at - unit / 2, top: guide.from, width: unit, height: guide.to - guide.from }
                  : { top: guide.at - unit / 2, left: guide.from, height: unit, width: guide.to - guide.from }),
              }}
            />
          ))}
          {snapped.gaps.map((gap) => (
            <Measure key={`${gap.axis}${gap.from}${gap.at}`} gap={gap} unit={unit} />
          ))}
          {marquee ? (
            <div
              className="pointer-events-none absolute border border-primary bg-primary/10"
              style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, borderWidth: unit }}
            />
          ) : null}
        </div>
      </div>

      <div className="absolute right-2 bottom-2 flex items-center gap-1 sm:right-3 sm:bottom-3 rounded-lg border bg-card/95 p-1 shadow-sm backdrop-blur">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 pointer-coarse:size-10"
          aria-label="Zoom out"
          onClick={() => zoomAt(1 / 1.25)}
        >
          <Minus size={16} />
        </Button>
        <button
          type="button"
          className="min-h-9 pointer-coarse:min-h-10 min-w-14 rounded-md px-2 text-xs tabular-nums hover:bg-accent"
          title="Reset to 100%"
          onClick={() => zoomAt(1 / view.zoom)}
        >
          {Math.round(view.zoom * 100)}%
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 pointer-coarse:size-10"
          aria-label="Zoom in"
          onClick={() => zoomAt(1.25)}
        >
          <Plus size={16} />
        </Button>
        <Button type="button" variant="ghost" size="sm" className="min-h-9 pointer-coarse:min-h-10" onClick={fit}>
          Fit
        </Button>
      </div>
      <p className="pointer-events-none absolute bottom-3 left-3 hidden text-xs text-muted-foreground xl:block">
        Scroll to pan · Ctrl + scroll to zoom · Space + drag to pan · ? for shortcuts
      </p>
    </div>
  );
}

/** A distance between two boxes: a line with end ticks and its length in a pink label. */
function Measure({
  gap,
  unit,
}: Readonly<{ gap: { axis: "x" | "y"; from: number; to: number; at: number; distance: number }; unit: number }>) {
  const horizontal = gap.axis === "x";
  const length = gap.to - gap.from;
  const tick = 6 * unit;

  return (
    <div className="pointer-events-none absolute" data-testid="snap-gap" style={{ color: GUIDE }}>
      <div
        className="absolute"
        style={{
          background: GUIDE,
          ...(horizontal
            ? { left: gap.from, top: gap.at - unit / 2, width: length, height: unit }
            : { top: gap.from, left: gap.at - unit / 2, height: length, width: unit }),
        }}
      />
      {[gap.from, gap.to].map((end) => (
        <div
          key={end}
          className="absolute"
          style={{
            background: GUIDE,
            ...(horizontal
              ? { left: end - unit / 2, top: gap.at - tick / 2, width: unit, height: tick }
              : { top: end - unit / 2, left: gap.at - tick / 2, height: unit, width: tick }),
          }}
        />
      ))}
      <div
        className="absolute rounded-sm px-1 text-center font-medium whitespace-nowrap text-white tabular-nums"
        style={{
          background: GUIDE,
          fontSize: 10 * unit,
          lineHeight: `${14 * unit}px`,
          left: horizontal ? gap.from + length / 2 : gap.at + 5 * unit,
          top: horizontal ? gap.at + 4 * unit : gap.from + length / 2 - 7 * unit,
          transform: horizontal ? "translateX(-50%)" : undefined,
        }}
      >
        {trim(gap.distance)}
      </div>
    </div>
  );
}

function Outline({
  box,
  unit,
  primary = false,
  dashed = false,
}: Readonly<{ box: Box; unit: number; primary?: boolean; dashed?: boolean }>) {
  return (
    <div
      className="pointer-events-none absolute"
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
        outline: `${unit * (primary ? 1.5 : 1)}px ${dashed ? "dashed" : "solid"} var(--ring)`,
        outlineOffset: 0,
      }}
    />
  );
}

function Handles({
  box,
  unit,
  coarse,
  widthOnly,
  onResize,
  onRotate,
}: Readonly<{ box: Box; unit: number; coarse: boolean; widthOnly: boolean; onResize: (handle: Handle) => void; onRotate: () => void }>) {
  // A fingertip needs a bigger target than a mouse pointer.
  const size = (coarse ? 22 : 10) * unit;
  // Text only changes width: its height follows the font size, which lives in the properties panel.
  const handles = widthOnly ? HANDLES.filter(({ handle }) => handle === "e" || handle === "w") : HANDLES;

  return (
    <div
      className="absolute"
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
        pointerEvents: "none",
      }}
    >
      {handles.map(({ handle, x, y, cursor }) => (
        <div
          key={handle}
          role="presentation"
          data-handle={handle}
          className="absolute border-primary bg-background"
          style={{
            left: `calc(${x * 100}% - ${size / 2}px)`,
            top: `calc(${y * 100}% - ${size / 2}px)`,
            width: size,
            height: size,
            borderWidth: unit * 1.5,
            borderStyle: "solid",
            cursor,
            pointerEvents: "auto",
            borderRadius: unit * 2,
          }}
          onPointerDown={(event) => {
            event.stopPropagation();
            onResize(handle);
          }}
        />
      ))}
      <div
        className="absolute bg-primary"
        style={{ left: `calc(50% - ${unit / 2}px)`, top: -22 * unit, width: unit, height: 22 * unit, pointerEvents: "none" }}
      />
      <div
        role="presentation"
        data-handle="rotate"
        className="absolute rounded-full border-primary bg-background"
        style={{
          left: `calc(50% - ${size / 2}px)`,
          top: -22 * unit - size / 2,
          width: size,
          height: size,
          borderWidth: unit * 1.5,
          borderStyle: "solid",
          cursor: "grab",
          pointerEvents: "auto",
        }}
        onPointerDown={(event) => {
          event.stopPropagation();
          onRotate();
        }}
      />
    </div>
  );
}
