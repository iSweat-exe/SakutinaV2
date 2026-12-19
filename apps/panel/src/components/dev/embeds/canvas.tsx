"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Minus, Plus } from "runeicons-react";
import type { DesignValues, EmbedDesign, Layer } from "@sakutina/embed-design";
import { Button } from "@/components/ui/button";
import { boundsOf, moveLayers, resizeBox, rotationFrom, snapMove, patchLayers, type Guides, type Handle } from "@/lib/embeds/model";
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

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export type CanvasProps = Readonly<{
  design: EmbedDesign;
  selection: readonly string[];
  onSelect: (ids: readonly string[]) => void;
  /** `gesture: "start"` begins one undo step, `"continue"` updates it, `null` is an ordinary change. */
  onChange: (design: EmbedDesign, gesture: "start" | "continue") => void;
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

/** The drawing surface: zoom and pan, selection, move, resize, rotate, snapping guides and marquee. */
export function EmbedCanvas(props: CanvasProps) {
  const { design, selection, engineImage } = props;
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [guides, setGuides] = useState<Guides>({ x: [], y: [] });
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const latest = useRef({ props, view });
  const gesture = useRef<Gesture | null>(null);
  const space = useRef(false);
  const fitted = useRef(false);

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

      if (current.kind === "marquee") {
        const rect = {
          x: Math.min(current.start.x, point.x),
          y: Math.min(current.start.y, point.y),
          w: Math.abs(point.x - current.start.x),
          h: Math.abs(point.y - current.start.y),
        };
        const hit = p.design.layers
          .filter((layer) => layer.visible && !layer.locked)
          .filter((layer) => {
            const bounds = boundsOf([layer])!;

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

        if (!current.moved && Math.hypot(dx, dy) * latest.current.view.zoom < 3) {
          return;
        }

        const moved = moveLayers(current.original, current.ids, dx, dy);
        const targets = moved.layers.filter((layer) => current.ids.includes(layer.id));
        const bounds = boundsOf(targets);
        const others = moved.layers.filter((layer) => layer.visible && !current.ids.includes(layer.id)).map((layer) => boundsOf([layer])!);
        const snapped =
          bounds && p.snap
            ? snapMove(bounds, others, p.design, { threshold: SNAP_PX / latest.current.view.zoom, grid: event.altKey ? null : p.grid })
            : null;

        setGuides(snapped?.guides ?? { x: [], y: [] });
        gesture.current = { ...current, moved: true };
        p.onChange(snapped ? moveLayers(current.original, current.ids, dx + snapped.dx, dy + snapped.dy) : moved, mode);

        return;
      }

      const layer = current.original.layers.find((candidate) => candidate.id === current.id);

      if (!layer) {
        return;
      }

      gesture.current = { ...current, moved: true };

      if (current.kind === "resize") {
        const box = resizeBox(layer, current.handle, point, { keepAspect: event.shiftKey });

        p.onChange(
          patchLayers(current.original, [current.id], (target) => ({ ...target, ...box })),
          mode,
        );
      } else {
        const rotation = rotationFrom(layer, point, event.shiftKey ? 15 : undefined);

        p.onChange(
          patchLayers(current.original, [current.id], (target) => ({ ...target, rotation })),
          mode,
        );
      }
    };

    const up = () => {
      const current = gesture.current;

      if (current?.kind === "move" && !current.moved && current.collapseTo) {
        latest.current.props.onSelect([current.collapseTo]);
      }

      gesture.current = null;
      setGuides({ x: [], y: [] });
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

  function onViewportPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const layerId = target.closest<HTMLElement>("[data-layer-id]")?.dataset.layerId;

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
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;
      const selected = selection.includes(layerId);
      const ids = additive
        ? selected
          ? selection.filter((id) => id !== layerId)
          : [...selection, layerId]
        : selected
          ? selection
          : [layerId];

      props.onSelect(ids);

      if (ids.includes(layerId)) {
        gesture.current = {
          kind: "move",
          start: toCanvas(event),
          original: design,
          ids,
          collapseTo: !additive && selected && selection.length > 1 ? layerId : null,
          moved: false,
        };
      }

      return;
    }

    const additive = event.shiftKey;

    if (!additive) {
      props.onSelect([]);
    }

    gesture.current = { kind: "marquee", start: toCanvas(event), base: additive ? selection : [] };
  }

  const selected = design.layers.filter((layer) => selection.includes(layer.id));
  const single = selected.length === 1 && !selected[0]!.locked ? selected[0]! : null;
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

          {selected.map((layer) => (
            <Outline key={layer.id} layer={layer} unit={unit} primary={single?.id === layer.id} />
          ))}

          {single ? (
            <Handles
              layer={single}
              unit={unit}
              onResize={(handle) => (gesture.current = { kind: "resize", handle, original: design, id: single.id, moved: false })}
              onRotate={() => (gesture.current = { kind: "rotate", original: design, id: single.id, moved: false })}
            />
          ) : null}

          {guides.x.map((x) => (
            <div
              key={`x${x}`}
              className="pointer-events-none absolute bg-primary"
              style={{ left: x - unit / 2, top: 0, width: unit, height: design.height }}
            />
          ))}
          {guides.y.map((y) => (
            <div
              key={`y${y}`}
              className="pointer-events-none absolute bg-primary"
              style={{ top: y - unit / 2, left: 0, height: unit, width: design.width }}
            />
          ))}
          {marquee ? (
            <div
              className="pointer-events-none absolute border border-primary bg-primary/10"
              style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, borderWidth: unit }}
            />
          ) : null}
        </div>
      </div>

      <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border bg-card/95 p-1 shadow-sm backdrop-blur">
        <Button type="button" variant="ghost" size="icon" className="size-9" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.25)}>
          <Minus size={16} />
        </Button>
        <button
          type="button"
          className="min-h-9 min-w-14 rounded-md px-2 text-xs tabular-nums hover:bg-accent"
          title="Reset to 100%"
          onClick={() => zoomAt(1 / view.zoom)}
        >
          {Math.round(view.zoom * 100)}%
        </button>
        <Button type="button" variant="ghost" size="icon" className="size-9" aria-label="Zoom in" onClick={() => zoomAt(1.25)}>
          <Plus size={16} />
        </Button>
        <Button type="button" variant="ghost" size="sm" className="min-h-9" onClick={fit}>
          Fit
        </Button>
      </div>
      <p className="pointer-events-none absolute bottom-3 left-3 hidden text-xs text-muted-foreground md:block">
        Scroll to pan · Ctrl + scroll to zoom · Space + drag to pan · Alt disables grid snapping
      </p>
    </div>
  );
}

function Outline({ layer, unit, primary }: Readonly<{ layer: Layer; unit: number; primary: boolean }>) {
  return (
    <div
      className="pointer-events-none absolute"
      style={{
        left: layer.x,
        top: layer.y,
        width: layer.w,
        height: layer.h,
        transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
        outline: `${unit * (primary ? 1.5 : 1)}px solid var(--ring)`,
        outlineOffset: 0,
      }}
    />
  );
}

function Handles({
  layer,
  unit,
  onResize,
  onRotate,
}: Readonly<{ layer: Layer; unit: number; onResize: (handle: Handle) => void; onRotate: () => void }>) {
  const size = 10 * unit;
  // Text only changes width: its height follows the font size, which lives in the properties panel.
  const handles = layer.type === "text" ? HANDLES.filter(({ handle }) => handle === "e" || handle === "w") : HANDLES;

  return (
    <div
      className="absolute"
      style={{
        left: layer.x,
        top: layer.y,
        width: layer.w,
        height: layer.h,
        transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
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
