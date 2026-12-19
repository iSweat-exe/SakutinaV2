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
/** `font` is a Google Fonts family; without it the bundled Geist is drawn. `weight` and `italic` default to 400 and upright. */
export type TextLayer = LayerBase &
  Readonly<{ type: "text"; text: string; size: number; color: string; align: Align; font?: string; weight?: number; italic?: boolean }>;
export type ImageLayer = LayerBase & Readonly<{ type: "image"; source: ImageSource; radius: number }>;
export type GifLayer = LayerBase & Readonly<{ type: "gif"; asset: string; radius: number }>;
export type ProgressLayer = LayerBase & Readonly<{ type: "progress"; value: ProgressValue; color: string; track: string; radius: number }>;

export type Layer = RectLayer | TextLayer | ImageLayer | GifLayer | ProgressLayer;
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

  for (const layer of design.layers) {
    if (layer.type === "gif") {
      found.add(layer.asset);
    } else if (layer.type === "image" && layer.source.kind === "asset") {
      found.add(layer.source.asset);
    }
  }

  return [...found];
}

/** Whether rendering the design produces an animated GIF. */
export function isAnimated(design: EmbedDesign): boolean {
  return design.background.kind === "asset" && isGifAsset(design.background.asset)
    ? true
    : design.layers.some((layer) => layer.type === "gif" && layer.visible);
}
