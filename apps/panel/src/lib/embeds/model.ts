import { LIMITS, TEXT_LINE_HEIGHT, type EmbedDesign, type Layer, type LayerType } from "@sakutina/embed-design";
import { MIN_LAYER_SIZE, round } from "./geometry";
import { nextId, nextName } from "./tree";

/** Pure operations of the embed editor on an immutable design: everything the UI does goes through here so it can be tested. */

const LABELS: Readonly<Record<LayerType, string>> = {
  rect: "Rectangle",
  text: "Text",
  image: "Image",
  gif: "GIF",
  progress: "Progress bar",
  group: "Group",
};

export const layerTypeLabel = (type: LayerType): string => LABELS[type];

export function newDesign(name: string, width = 700, height = 260): EmbedDesign {
  return { version: 1, name, width, height, background: { kind: "color", color: "#14161a" }, layers: [] };
}

/** A sensible new layer centered on the canvas; `asset` and `size` are for pictures. */
export function newLayer(
  design: EmbedDesign,
  type: Exclude<LayerType, "group">,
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
        ...centered(Math.min(320, design.width - 20), round(size * TEXT_LINE_HEIGHT)),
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
        trackRadius: 7,
        borderWidth: 0,
        borderColor: "#ffffff",
        gradient: null,
      };
  }
}

/** Largest size with the picture's ratio that fits in half the canvas (so a big photo does not cover everything). */
export function fit(
  size: Readonly<{ w: number; h: number }>,
  canvas: Readonly<{ width: number; height: number }>,
): Readonly<{ w: number; h: number }> {
  const scale = Math.min(1, (canvas.width * 0.5) / size.w, (canvas.height * 0.5) / size.h);

  return { w: Math.max(MIN_LAYER_SIZE, round(size.w * scale)), h: Math.max(MIN_LAYER_SIZE, round(size.h * scale)) };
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

/** Rewrites media references after files were stored under different names (an import that avoided a clash). */
export function renameAssets(design: EmbedDesign, renames: ReadonlyMap<string, string>): EmbedDesign {
  const rename = (asset: string) => renames.get(asset) ?? asset;
  const follow = (layer: Layer): Layer => {
    if (layer.type === "group") return { ...layer, children: layer.children.map(follow) };
    if (layer.type === "gif") return { ...layer, asset: rename(layer.asset) };
    if (layer.type === "image" && layer.source.kind === "asset")
      return { ...layer, source: { kind: "asset", asset: rename(layer.source.asset) } };

    return layer;
  };

  return {
    ...design,
    background: design.background.kind === "asset" ? { kind: "asset", asset: rename(design.background.asset) } : design.background,
    layers: design.layers.map(follow),
  };
}

export * from "./geometry";
export * from "./snap";
export * from "./tree";
