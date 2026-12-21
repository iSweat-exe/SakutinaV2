"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { unplaceBox, placeBox, type DesignValues, type EmbedDesign } from "@sakutina/embed-design";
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
import { BackgroundView, DesignView, type MediaResolver } from "@/components/dev/embeds/layer-view";
import { geist } from "@/components/dev/embeds/embed-font";
import { wheelZoomFactor } from "@/v2/wheel-zoom";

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
const GUIDE = "var(--guide)";
const NO_GUIDES: Snapped = { guides: [], gaps: [] };

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
const trim = (value: number) => String(round(Math.round(value * 100) / 100));

/** What the toolbar of the editor can ask of the canvas. */
export type CanvasHandle = Readonly<{ zoomIn: () => void; zoomOut: () => void; reset: () => void; fit: () => void }>;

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
  /** Called with the zoom factor (1 = 100%) whenever it changes. */
  onZoom?: (zoom: number) => void;
  /** The properties drawer covers the lower half on a phone: the fit leaves it free. */
  drawerOpen?: boolean;
}>;

/** The drawing surface: zoom and pan, selection, groups, move, resize, rotate, smart guides and marquee. */
export const EmbedCanvas = forwardRef<CanvasHandle, CanvasProps>(function EmbedCanvas(props, ref) {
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
    // The floating panels sit on top of the canvas: fit the board into what they leave free.
    const narrow = width <= 760;
    const left = narrow ? 0 : width > 900 ? 248 : 0;
    const top = narrow ? 116 : 76;
    const bottom = narrow ? (latest.current.props.drawerOpen ? height * 0.55 + 24 : 84) : 92;
    const free = { w: width - left - 48, h: height - top - bottom };
    const zoom = clampZoom(Math.min(free.w / design.width, free.h / design.height, 1.25));

    setView({ zoom, x: left + 24 + (free.w - design.width * zoom) / 2, y: top + (free.h - design.height * zoom) / 2 });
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
        zoomAt(wheelZoomFactor(event), { x: event.clientX - rect.left, y: event.clientY - rect.top });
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
      // Snapping is switched off by the toggle, or while Ctrl/Cmd is held during a move or a resize.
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
        // Ctrl/Cmd bypasses snapping for this resize, as it does for a move; Shift alone keeps the ratio.
        const useSnap = p.snap && unrotated && !event.ctrlKey && !event.metaKey;
        const aim = useSnap ? snapResizePointer(world, current.handle, point, others, p.design, { threshold, grid: p.grid }) : point;
        const next = resizeBox(world, current.handle, aim, {
          keepAspect: event.shiftKey && found.layer.type !== "text",
          fromCenter: event.altKey,
        });
        const local = unplaceBox(frame, next);

        setSnapped(useSnap ? guidesFor(boundsOf([next])!, others, p.design) : NO_GUIDES);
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

  useImperativeHandle(
    ref,
    () => ({ zoomIn: () => zoomAt(1.25), zoomOut: () => zoomAt(1 / 1.25), reset: () => zoomAt(1 / latest.current.view.zoom), fit }),
    [zoomAt, fit],
  );

  const onZoom = props.onZoom;

  useEffect(() => onZoom?.(view.zoom), [onZoom, view.zoom]);

  return (
    <div
      ref={viewport}
      data-testid="embed-viewport"
      className={`cvp${panning ? " pan" : ""}`}
      onPointerDown={onViewportPointerDown}
      onDoubleClick={onViewportDoubleClick}
      onContextMenu={onViewportContextMenu}
      style={{ ["--ik" as string]: unit }}
    >
      <div
        className={`${geist.variable} lay`}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, width: design.width, height: design.height }}
      >
        <div className="blab">
          <b>{design.name}</b>
          <span>
            {design.width} × {design.height}
          </span>
        </div>
        <div className="board" style={{ width: design.width, height: design.height, transition: "none" }} data-testid="embed-stage">
          <div className="clip">
            <BackgroundView design={design} media={props.media} />
            <div style={{ position: "absolute", inset: 0, opacity: engineImage ? 0 : undefined }}>
              <DesignView design={design} values={props.values} imageUrls={props.imageUrls} media={props.media} />
            </div>
            {engineImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- engine output (blob:), not an optimizable asset
              <img
                src={engineImage}
                alt="Engine preview"
                draggable={false}
                data-testid="engine-image"
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
              />
            ) : null}
            {gridOn ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  backgroundImage:
                    "linear-gradient(to right, rgba(128,128,128,.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(128,128,128,.22) 1px, transparent 1px)",
                  backgroundSize: `${props.grid}px ${props.grid}px`,
                }}
              />
            ) : null}
          </div>
        </div>

        {scopeBox ? <Outline box={scopeBox} dashed /> : null}
        {selected.map(({ id, box }) => (
          <Outline key={id} box={box} multi={selected.length > 1} primary={single?.id === id} />
        ))}

        {single && singleLayer ? (
          <Handles
            box={single.box}
            tag={`${Math.round(single.box.w)} × ${Math.round(single.box.h)}`}
            coarse={coarse}
            widthOnly={singleLayer.type === "text"}
            onResize={(handle) => (gesture.current = { kind: "resize", handle, original: design, id: single.id, moved: false })}
            onRotate={() => (gesture.current = { kind: "rotate", original: design, id: single.id, moved: false })}
          />
        ) : null}

        {snapped.guides.map((guide) => (
          <i
            key={`${guide.axis}${guide.at}`}
            data-testid="snap-guide"
            className={`gd ${guide.axis === "x" ? "v" : "h"}`}
            style={
              guide.axis === "x"
                ? { left: guide.at, top: guide.from, height: guide.to - guide.from }
                : { top: guide.at, left: guide.from, width: guide.to - guide.from }
            }
          />
        ))}
        {snapped.gaps.map((gap) => (
          <Measure key={`${gap.axis}${gap.from}${gap.at}`} gap={gap} unit={unit} />
        ))}
        {marquee ? <div className="marq" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} /> : null}
      </div>
    </div>
  );
});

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
  primary = false,
  dashed = false,
  multi = false,
}: Readonly<{ box: Box; primary?: boolean; dashed?: boolean; multi?: boolean }>) {
  return (
    <div
      className={`selbox${multi ? " multi" : ""}`}
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
        ...(dashed ? { boxShadow: "none", outline: "calc(1.5px * var(--ik)) dashed var(--accent)" } : {}),
        ...(primary || multi || dashed ? {} : { opacity: 0.7 }),
      }}
    />
  );
}

function Handles({
  box,
  tag,
  coarse,
  widthOnly,
  onResize,
  onRotate,
}: Readonly<{ box: Box; tag: string; coarse: boolean; widthOnly: boolean; onResize: (handle: Handle) => void; onRotate: () => void }>) {
  // Text only changes width: its height follows the font size, which lives in the properties drawer.
  const handles = widthOnly ? HANDLES.filter(({ handle }) => handle === "e" || handle === "w") : HANDLES;

  return (
    <div
      className="selbox"
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined,
        boxShadow: "none",
      }}
    >
      <span className="stag">{tag}</span>
      {handles.map(({ handle }) => (
        <i
          key={handle}
          role="presentation"
          data-handle={handle}
          className={`hdl ${handle}`}
          style={coarse ? { transform: "scale(1.8)" } : undefined}
          onPointerDown={(event) => {
            event.stopPropagation();
            onResize(handle);
          }}
        />
      ))}
      <i
        role="presentation"
        data-handle="rotate"
        className="rotk"
        title="Rotate (hold Shift for 15° steps)"
        style={coarse ? { transform: "scale(1.8)" } : undefined}
        onPointerDown={(event) => {
          event.stopPropagation();
          onRotate();
        }}
      />
    </div>
  );
}
