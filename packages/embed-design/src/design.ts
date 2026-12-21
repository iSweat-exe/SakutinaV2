/** Current file format; bump it (and migrate in `parseDesign`) when the shape changes. */
export const DESIGN_VERSION = 1;

export const LIMITS = {
  minSide: 16,
  maxSide: 2048,
  maxLayers: 64,
  maxTextLength: 500,
  maxLayerName: 60,
  maxFontSize: 512,
  /** Animated output limits; the Rust engine enforces the same numbers. */
  gifMaxSide: 512,
  gifMaxFrames: 60,
  gifMaxSeconds: 5,
  gifMaxBytes: 8 * 1024 * 1024,
  maxCoordinate: 10_000,
  /** Groups nested inside groups; the 64-layer cap counts groups and everything inside them. */
  maxGroupDepth: 4,
  maxBorderWidth: 256,
} as const;

/** Height of a text layer's box relative to its font size; the engine draws the baseline inside it (see `compose.ts`). */
export const TEXT_LINE_HEIGHT = 1.2;

export type Align = "left" | "center" | "right";

type LayerBase = Readonly<{
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees, clockwise, around the layer's center. */
  rotation: number;
  visible: boolean;
  locked: boolean;
}>;

export type Gradient = Readonly<{ to: string; direction: "horizontal" | "vertical" }>;

export type ImageSource = Readonly<{ kind: "asset"; asset: string }> | Readonly<{ kind: "variable"; name: string }>;

export type ProgressValue = Readonly<{ kind: "variable"; name: string }> | Readonly<{ kind: "fixed"; value: number }>;

export type RectLayer = LayerBase & Readonly<{ type: "rect"; color: string; radius: number; gradient: Gradient | null }>;
/**
 * `font` is a Google Fonts family; without it the bundled Geist is drawn. `weight` and `italic` default to 400 and upright.
 * `letterSpacing` is a percentage of the font size, as in Figma (negative tightens); absent means 0.
 */
export type TextLayer = LayerBase &
  Readonly<{
    type: "text";
    text: string;
    size: number;
    color: string;
    align: Align;
    font?: string;
    weight?: number;
    italic?: boolean;
    letterSpacing?: number;
  }>;
export type ImageLayer = LayerBase & Readonly<{ type: "image"; source: ImageSource; radius: number }>;
export type GifLayer = LayerBase & Readonly<{ type: "gif"; asset: string; radius: number }>;
/**
 * `radius` rounds the bar (the fill), `trackRadius` the track behind it; `border` draws a ring of `borderWidth` px around
 * the track; `gradient` fades the fill to a second color.
 */
export type ProgressLayer = LayerBase &
  Readonly<{
    type: "progress";
    value: ProgressValue;
    color: string;
    track: string;
    radius: number;
    trackRadius: number;
    borderWidth: number;
    borderColor: string;
    gradient: Gradient | null;
  }>;

/**
 * A container layer. `children` are drawn in the group's own space: their `x`/`y` are relative to the group's top-left
 * corner, and the group's `rotation` turns them all around the group's center. The box (`x`, `y`, `w`, `h`) is the frame
 * the editor shows; the engine only sees the flattened children (`composeDesign`).
 */
export type GroupLayer = LayerBase & Readonly<{ type: "group"; children: readonly Layer[] }>;

export type Layer = RectLayer | TextLayer | ImageLayer | GifLayer | ProgressLayer | GroupLayer;
export type LayerType = Layer["type"];

export type Background = Readonly<{ kind: "color"; color: string }> | Readonly<{ kind: "asset"; asset: string }>;

/** One embed image: a canvas and an ordered list of layers, bottom first. */
export type EmbedDesign = Readonly<{
  version: typeof DESIGN_VERSION;
  name: string;
  width: number;
  height: number;
  background: Background;
  layers: readonly Layer[];
}>;

export const NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;
/** A file name inside `assets/embeds/media/`: no path, no leading dot, known picture extension. */
export const ASSET_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(png|jpe?g|webp|gif)$/i;
export const COLOR_PATTERN = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export const isGifAsset = (asset: string): boolean => asset.toLowerCase().endsWith(".gif");

/** Every media file a design references (background and layers), without duplicates. */
export function assetsOf(design: EmbedDesign): readonly string[] {
  const found = new Set<string>();

  if (design.background.kind === "asset") {
    found.add(design.background.asset);
  }

  for (const layer of flattenLayers(design.layers)) {
    if (layer.type === "gif") {
      found.add(layer.asset);
    } else if (layer.type === "image" && layer.source.kind === "asset") {
      found.add(layer.source.asset);
    }
  }

  return [...found];
}

/** Every layer of a tree, groups before their children (depth first). */
export function flattenLayers(layers: readonly Layer[]): readonly Layer[] {
  return layers.flatMap((layer) => (layer.type === "group" ? [layer, ...flattenLayers(layer.children)] : [layer]));
}

/** How many layers a design holds, groups and their children included: this is what the layer cap counts. */
export const countLayers = (layers: readonly Layer[]): number => flattenLayers(layers).length;

/** Whether a layer is drawn: it and every group around it must be visible. */
function drawnGifs(layers: readonly Layer[]): boolean {
  return layers.some((layer) => layer.visible && (layer.type === "gif" || (layer.type === "group" && drawnGifs(layer.children))));
}

/** Whether rendering the design produces an animated GIF. */
export function isAnimated(design: EmbedDesign): boolean {
  return design.background.kind === "asset" && isGifAsset(design.background.asset) ? true : drawnGifs(design.layers);
}
