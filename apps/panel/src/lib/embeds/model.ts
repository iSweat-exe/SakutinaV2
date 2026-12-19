import { LIMITS, TEXT_LINE_HEIGHT, parseDesign, type EmbedDesign, type Layer, type LayerType } from "@sakutina/embed-design";

/** Pure operations of the embed editor on an immutable design: everything the UI does goes through here so it can be tested. */

export type Box = Readonly<{ x: number; y: number; w: number; h: number; rotation: number }>;
export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const MIN_LAYER_SIZE = 4;

const LABELS: Readonly<Record<LayerType, string>> = {
  rect: "Rectangle",
  text: "Text",
  image: "Image",
  gif: "GIF",
  progress: "Progress bar",
};

export const layerTypeLabel = (type: LayerType): string => LABELS[type];

const round = (value: number): number => Math.round(value * 100) / 100;

export function newDesign(name: string, width = 700, height = 260): EmbedDesign {
  return { version: 1, name, width, height, background: { kind: "color", color: "#14161a" }, layers: [] };
}

function nextId(design: EmbedDesign): string {
  const used = new Set(design.layers.map((layer) => layer.id));

  for (let n = 1; ; n += 1) {
    if (!used.has(`layer-${n}`)) {
      return `layer-${n}`;
    }
  }
}

function nextName(design: EmbedDesign, label: string): string {
  const used = new Set(design.layers.map((layer) => layer.name));

  for (let n = 1; ; n += 1) {
    if (!used.has(`${label} ${n}`)) {
      return `${label} ${n}`;
    }
  }
}

/** A sensible new layer centered on the canvas; `asset` and `size` are for pictures. */
export function newLayer(
  design: EmbedDesign,
  type: LayerType,
  options: Readonly<{ asset?: string; size?: Readonly<{ w: number; h: number }> }> = {},
): Layer {
  const base = { id: nextId(design), name: nextName(design, layerTypeLabel(type)), rotation: 0, visible: true, locked: false } as const;
  const centered = (w: number, h: number) => ({ x: round((design.width - w) / 2), y: round((design.height - h) / 2), w, h });

  switch (type) {
    case "rect":
      return { ...base, ...centered(160, 100), type, color: "#7c5cff", radius: 12, gradient: null };
    case "text": {
      const size = 28;

      return {
        ...base,
        ...centered(Math.min(320, design.width - 20), Math.round(size * TEXT_LINE_HEIGHT)),
        type,
        text: "Hello {{member.displayName}}",
        size,
        color: "#ffffff",
        align: "left",
      };
    }
    case "image": {
      const { w, h } = fit(options.size ?? { w: 128, h: 128 }, design);

      return {
        ...base,
        ...centered(w, h),
        type,
        radius: 0,
        source: options.asset ? { kind: "asset", asset: options.asset } : { kind: "variable", name: "member.avatar" },
      };
    }
    case "gif": {
      const { w, h } = fit(options.size ?? { w: 128, h: 128 }, design);

      return { ...base, ...centered(w, h), type, radius: 0, asset: options.asset ?? "" };
    }
    case "progress":
      return {
        ...base,
        ...centered(Math.min(320, design.width - 20), 14),
        type,
        value: { kind: "variable", name: "activity.progress" },
        color: "#7c5cff",
        track: "#2a2e38",
        radius: 7,
      };
  }
}

/** Largest size with the picture's ratio that fits in half the canvas (so a big photo does not cover everything). */
export function fit(
  size: Readonly<{ w: number; h: number }>,
  canvas: Readonly<{ width: number; height: number }>,
): Readonly<{ w: number; h: number }> {
  const scale = Math.min(1, (canvas.width * 0.5) / size.w, (canvas.height * 0.5) / size.h);

  return { w: Math.max(MIN_LAYER_SIZE, Math.round(size.w * scale)), h: Math.max(MIN_LAYER_SIZE, Math.round(size.h * scale)) };
}

export const canAddLayer = (design: EmbedDesign): boolean => design.layers.length < LIMITS.maxLayers;

export function addLayer(design: EmbedDesign, layer: Layer): EmbedDesign {
  return canAddLayer(design) ? { ...design, layers: [...design.layers, layer] } : design;
}

/** Applies `change` to the layers with these ids; a layer's type never changes. */
export function patchLayers(design: EmbedDesign, ids: readonly string[], change: (layer: Layer) => Layer): EmbedDesign {
  const wanted = new Set(ids);

  return { ...design, layers: design.layers.map((layer) => (wanted.has(layer.id) ? change(layer) : layer)) };
}

export function removeLayers(design: EmbedDesign, ids: readonly string[]): EmbedDesign {
  const gone = new Set(ids);

  return { ...design, layers: design.layers.filter((layer) => !gone.has(layer.id)) };
}

/** Copies the layers on top of the stack, shifted so the copy is visible; returns the new ids. */
export function duplicateLayers(
  design: EmbedDesign,
  ids: readonly string[],
  offset = 16,
): Readonly<{ design: EmbedDesign; ids: readonly string[] }> {
  const source = design.layers.filter((layer) => ids.includes(layer.id));

  return insertCopies(design, source, offset);
}

function insertCopies(
  design: EmbedDesign,
  source: readonly Layer[],
  offset: number,
): Readonly<{ design: EmbedDesign; ids: readonly string[] }> {
  let current = design;
  const created: string[] = [];

  for (const layer of source) {
    if (!canAddLayer(current)) {
      break;
    }

    const copy: Layer = {
      ...layer,
      id: nextId(current),
      name: `${layer.name} copy`.slice(0, LIMITS.maxLayerName),
      x: layer.x + offset,
      y: layer.y + offset,
      locked: false,
    };

    current = addLayer(current, copy);
    created.push(copy.id);
  }

  return { design: current, ids: created };
}

/** Moves a layer to `index` in the stack (0 is the bottom). */
export function moveLayerTo(design: EmbedDesign, id: string, index: number): EmbedDesign {
  const from = design.layers.findIndex((layer) => layer.id === id);

  if (from === -1) {
    return design;
  }

  const layers = [...design.layers];
  const [moved] = layers.splice(from, 1);

  layers.splice(Math.min(Math.max(index, 0), layers.length), 0, moved!);

  return { ...design, layers };
}

export function stepLayers(design: EmbedDesign, ids: readonly string[], direction: "forward" | "backward" | "front" | "back"): EmbedDesign {
  const selected = design.layers.filter((layer) => ids.includes(layer.id));
  const rest = design.layers.filter((layer) => !ids.includes(layer.id));

  if (direction === "front") {
    return { ...design, layers: [...rest, ...selected] };
  }

  if (direction === "back") {
    return { ...design, layers: [...selected, ...rest] };
  }

  const layers = [...design.layers];
  const indexes = selected.map((layer) => layers.findIndex((candidate) => candidate.id === layer.id));

  for (const index of direction === "forward" ? indexes.reverse() : indexes) {
    const target = direction === "forward" ? index + 1 : index - 1;

    if (target < 0 || target >= layers.length || ids.includes(layers[target]!.id)) {
      continue;
    }

    [layers[index], layers[target]] = [layers[target]!, layers[index]!];
  }

  return { ...design, layers };
}

export function moveLayers(design: EmbedDesign, ids: readonly string[], dx: number, dy: number): EmbedDesign {
  return patchLayers(design, ids, (layer) => (layer.locked ? layer : { ...layer, x: round(layer.x + dx), y: round(layer.y + dy) }));
}

/* ---- Geometry ---- */

const rotate = (x: number, y: number, degrees: number): [number, number] => {
  const radians = (degrees * Math.PI) / 180;

  return [x * Math.cos(radians) - y * Math.sin(radians), x * Math.sin(radians) + y * Math.cos(radians)];
};

export const centerOf = (box: Box): [number, number] => [box.x + box.w / 2, box.y + box.h / 2];

/** The four corners of a possibly rotated box, clockwise from the top-left. */
export function cornersOf(box: Box): [number, number][] {
  const [cx, cy] = centerOf(box);

  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([sx, sy]) => {
    const [rx, ry] = rotate((sx * box.w) / 2, (sy * box.h) / 2, box.rotation);

    return [cx + rx, cy + ry];
  });
}

/** Axis-aligned bounds of boxes, rotation included. */
export function boundsOf(boxes: readonly Box[]): Readonly<{ x: number; y: number; w: number; h: number }> | null {
  const points = boxes.flatMap(cornersOf);

  if (points.length === 0) {
    return null;
  }

  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];

  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const DIRECTION: Readonly<Record<Handle, readonly [number, number]>> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
};

/**
 * New box when `handle` is dragged to `pointer` (canvas coordinates). The opposite side stays where it is, also when the
 * layer is rotated: the pointer is projected on the layer's own axes. `keepAspect` applies to corner handles.
 */
export function resizeBox(
  box: Box,
  handle: Handle,
  pointer: Readonly<{ x: number; y: number }>,
  options: Readonly<{ keepAspect?: boolean }> = {},
): Box {
  const [hx, hy] = DIRECTION[handle];
  const [cx, cy] = centerOf(box);
  const [px, py] = rotate(pointer.x - cx, pointer.y - cy, -box.rotation);
  const fixedX = (-hx * box.w) / 2;
  const fixedY = (-hy * box.h) / 2;
  let w = hx === 0 ? box.w : Math.max(MIN_LAYER_SIZE, (px - fixedX) * hx);
  let h = hy === 0 ? box.h : Math.max(MIN_LAYER_SIZE, (py - fixedY) * hy);

  if (options.keepAspect && hx !== 0 && hy !== 0) {
    const scale = Math.max(w / box.w, h / box.h);

    [w, h] = [Math.max(MIN_LAYER_SIZE, box.w * scale), Math.max(MIN_LAYER_SIZE, box.h * scale)];
  }

  const localCenterX = hx === 0 ? 0 : fixedX + (hx * w) / 2;
  const localCenterY = hy === 0 ? 0 : fixedY + (hy * h) / 2;
  const [wx, wy] = rotate(localCenterX, localCenterY, box.rotation);

  return { x: round(cx + wx - w / 2), y: round(cy + wy - h / 2), w: round(w), h: round(h), rotation: box.rotation };
}

/** Rotation after dragging the rotation knob to `pointer`; `step` snaps to multiples of that many degrees. */
export function rotationFrom(box: Box, pointer: Readonly<{ x: number; y: number }>, step?: number): number {
  const [cx, cy] = centerOf(box);
  const degrees = (Math.atan2(pointer.y - cy, pointer.x - cx) * 180) / Math.PI + 90;
  const normalized = (((((step ? Math.round(degrees / step) * step : degrees) + 180) % 360) + 360) % 360) - 180;

  return round(normalized);
}

export type Guides = Readonly<{ x: readonly number[]; y: readonly number[] }>;

/**
 * Snaps a box being moved: first to the canvas edges/center and the edges/centers of other layers (guides), then to the
 * grid. Returns the correction to add to the move, and the guide lines to draw.
 */
export function snapMove(
  moving: Readonly<{ x: number; y: number; w: number; h: number }>,
  others: readonly Readonly<{ x: number; y: number; w: number; h: number }>[],
  canvas: Readonly<{ width: number; height: number }>,
  options: Readonly<{ threshold: number; grid: number | null }>,
): Readonly<{ dx: number; dy: number; guides: Guides }> {
  const axis = (
    start: number,
    size: number,
    extent: number,
    pick: (box: { x: number; y: number; w: number; h: number }) => readonly number[],
  ) => {
    const targets = [0, extent / 2, extent, ...others.flatMap(pick)];
    const points = [start, start + size / 2, start + size];
    let best: { delta: number; at: number } | null = null;

    for (const target of targets) {
      for (const point of points) {
        const delta = target - point;

        if (Math.abs(delta) <= options.threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
          best = { delta, at: target };
        }
      }
    }

    if (best) {
      return { delta: best.delta, guides: [best.at] };
    }

    return options.grid ? { delta: Math.round(start / options.grid) * options.grid - start, guides: [] } : { delta: 0, guides: [] };
  };

  const x = axis(moving.x, moving.w, canvas.width, (box) => [box.x, box.x + box.w / 2, box.x + box.w]);
  const y = axis(moving.y, moving.h, canvas.height, (box) => [box.y, box.y + box.h / 2, box.y + box.h]);

  return { dx: x.delta, dy: y.delta, guides: { x: x.guides, y: y.guides } };
}

/* ---- Clipboard ---- */

const CLIPBOARD_TAG = "sakutina-embed-layers";

export const copyLayers = (design: EmbedDesign, ids: readonly string[]): string =>
  JSON.stringify({ kind: CLIPBOARD_TAG, layers: design.layers.filter((layer) => ids.includes(layer.id)) });

/** Pastes copied layers (also from another design); anything that is not valid layer JSON is ignored. */
export function pasteLayers(design: EmbedDesign, text: string): Readonly<{ design: EmbedDesign; ids: readonly string[] }> | null {
  let payload: unknown;

  try {
    payload = JSON.parse(text);
  } catch {
    return null;
  }

  if (typeof payload !== "object" || payload === null || (payload as { kind?: unknown }).kind !== CLIPBOARD_TAG) {
    return null;
  }

  const layers = (payload as { layers?: unknown }).layers;
  // The strict design parser validates the layers; pasted ids may clash, so they are renumbered on insertion.
  const checked = parseDesign({
    ...design,
    layers: Array.isArray(layers) ? layers.map((layer: unknown, index) => ({ ...(layer as object), id: `p${index}` })) : null,
  });

  return checked.ok && checked.design.layers.length > 0 ? insertCopies(design, checked.design.layers, 16) : null;
}

/* ---- Text ---- */

/** Inserts `{{name}}` at the caret (or over the selection) and returns the new text and caret position. */
export function insertVariable(text: string, start: number, end: number, name: string): Readonly<{ text: string; caret: number }> {
  const token = `{{${name}}}`;

  return {
    text: `${text.slice(0, start)}${token}${text.slice(end)}`.slice(0, LIMITS.maxTextLength),
    caret: Math.min(start + token.length, LIMITS.maxTextLength),
  };
}

/* ---- History ---- */

export type History<T> = Readonly<{ past: readonly T[]; present: T; future: readonly T[]; key: string | null; at: number }>;

const MAX_HISTORY = 100;
const COALESCE_MS = 700;

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], key: null, at: 0 });

/**
 * Records a change. Successive changes with the same `key` within a short time (typing, dragging a slider, arrow
 * presses) are one undo step.
 */
export function commit<T>(history: History<T>, next: T, key: string | null = null, now = Date.now()): History<T> {
  if (Object.is(next, history.present)) {
    return history;
  }

  if (key !== null && key === history.key && now - history.at < COALESCE_MS) {
    return { ...history, present: next, at: now };
  }

  return { past: [...history.past, history.present].slice(-MAX_HISTORY), present: next, future: [], key, at: now };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);

  return previous === undefined
    ? history
    : { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future], key: null, at: 0 };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...future] = history.future;

  return next === undefined ? history : { past: [...history.past, history.present], present: next, future, key: null, at: 0 };
}

/** Like `commit` but replaces the current step instead of adding one: for the later frames of a drag. */
export function replace<T>(history: History<T>, next: T): History<T> {
  return Object.is(next, history.present) ? history : { ...history, present: next };
}

export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** Aligns layers to their common bounds, or to the canvas when only one is selected. */
export function alignLayers(design: EmbedDesign, ids: readonly string[], mode: AlignMode): EmbedDesign {
  const targets = design.layers.filter((layer) => ids.includes(layer.id) && !layer.locked);
  const area = targets.length === 1 ? { x: 0, y: 0, w: design.width, h: design.height } : boundsOf(targets);

  if (!area) {
    return design;
  }

  return patchLayers(design, ids, (layer) => {
    const bounds = boundsOf([layer])!;
    const shift = {
      left: [area.x - bounds.x, 0],
      center: [area.x + area.w / 2 - (bounds.x + bounds.w / 2), 0],
      right: [area.x + area.w - (bounds.x + bounds.w), 0],
      top: [0, area.y - bounds.y],
      middle: [0, area.y + area.h / 2 - (bounds.y + bounds.h / 2)],
      bottom: [0, area.y + area.h - (bounds.y + bounds.h)],
    }[mode];

    return layer.locked ? layer : { ...layer, x: round(layer.x + shift[0]), y: round(layer.y + shift[1]) };
  });
}

/** Rewrites media references after files were stored under different names (an import that avoided a clash). */
export function renameAssets(design: EmbedDesign, renames: ReadonlyMap<string, string>): EmbedDesign {
  const rename = (asset: string) => renames.get(asset) ?? asset;

  return {
    ...design,
    background: design.background.kind === "asset" ? { kind: "asset", asset: rename(design.background.asset) } : design.background,
    layers: design.layers.map((layer) => {
      if (layer.type === "gif") return { ...layer, asset: rename(layer.asset) };
      if (layer.type === "image" && layer.source.kind === "asset")
        return { ...layer, source: { kind: "asset", asset: rename(layer.source.asset) } };

      return layer;
    }),
  };
}
