import { isAnimated, isGifAsset, type EmbedDesign, type Layer } from "./design.ts";
import { childFrame, IDENTITY_FRAME, placeBox, type Frame } from "./frame.ts";
import { fontKey, fontRequestOf, type FontFiles } from "./fonts.ts";
import { fillText, type DesignValues } from "./variables.ts";

/**
 * What the native engine draws. Structurally identical to `SceneInput` of `@sakutina/native`, which the bot passes it to;
 * redeclared here so this package stays free of the addon.
 */
export type ScenePlanLayer = Readonly<{
  kind: "rect" | "text" | "image" | "gif";
  x: number;
  y: number;
  w?: number;
  h?: number;
  radius?: number;
  color?: string;
  color2?: string;
  gradient?: "horizontal" | "vertical";
  rotation?: number;
  text?: string;
  size?: number;
  align?: "left" | "center" | "right";
  maxWidth?: number;
  /** Extra pixels between characters (the design stores a percentage of the size). */
  letterSpacing?: number;
  data?: Uint8Array;
  /** Encoded TTF of the text's font; absent for the bundled font. */
  font?: Uint8Array;
}>;

export type ScenePlan = Readonly<{ width: number; height: number; background: string; layers: readonly ScenePlanLayer[] }>;

export type ComposedDesign = Readonly<{
  scene: ScenePlan;
  /** `gif` when a GIF layer is visible: the engine then produces an animated GIF. */
  format: "png" | "gif";
  /** Layers skipped because their picture was missing; rendering still succeeds. */
  warnings: readonly string[];
}>;

/** Where the baseline sits inside a text box: leaves room for descenders under a `TEXT_LINE_HEIGHT` tall box. */
export const BASELINE = 0.9;

/** Media files by name, as read from `assets/embeds/media/`. */
export type MediaFiles = Readonly<Record<string, Uint8Array | undefined>>;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

function rotateAround(point: readonly [number, number], center: readonly [number, number], degrees: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  const [dx, dy] = [point[0] - center[0], point[1] - center[1]];

  return [center[0] + dx * Math.cos(radians) - dy * Math.sin(radians), center[1] + dx * Math.sin(radians) + dy * Math.cos(radians)];
}

/**
 * Turns a validated design and resolved values into a scene for the engine. Pure: media bytes and values come in,
 * nothing is read or drawn here. A progress bar becomes two rectangles; the fill is pivoted around the bar's center so a
 * rotated bar stays one piece.
 */
export function composeDesign(design: EmbedDesign, values: DesignValues, media: MediaFiles, fonts: FontFiles = {}): ComposedDesign {
  const layers: ScenePlanLayer[] = [];
  const warnings: string[] = [];
  const bytes = (asset: string, where: string): Uint8Array | undefined => {
    const found = media[asset];

    if (!found) {
      warnings.push(`${where}: media "${asset}" is missing`);
    }

    return found;
  };

  let background = "#000000";

  if (design.background.kind === "color") {
    background = design.background.color;
  } else {
    const asset = design.background.asset;
    const data = bytes(asset, "background");

    if (data) {
      layers.push({ kind: isGifAsset(asset) ? "gif" : "image", x: 0, y: 0, w: design.width, h: design.height, data });
    }
  }

  for (const layer of design.layers) {
    layers.push(...composeTree(layer, IDENTITY_FRAME, values, bytes, fonts));
  }

  return {
    scene: { width: design.width, height: design.height, background, layers },
    format: isAnimated(design) ? "gif" : "png",
    warnings,
  };
}

function composeTree(
  layer: Layer,
  frame: Frame,
  values: DesignValues,
  bytes: (asset: string, where: string) => Uint8Array | undefined,
  fonts: FontFiles,
): ScenePlanLayer[] {
  if (!layer.visible) {
    return [];
  }

  if (layer.type === "group") {
    const inner = childFrame(frame, layer);

    return layer.children.flatMap((child) => composeTree(child, inner, values, bytes, fonts));
  }

  return composeLayer(placeBox(frame, layer), values, bytes, fonts);
}

function composeLayer(
  layer: Exclude<Layer, { type: "group" }>,
  values: DesignValues,
  bytes: (asset: string, where: string) => Uint8Array | undefined,
  fonts: FontFiles,
): ScenePlanLayer[] {
  const box = { x: layer.x, y: layer.y, w: layer.w, h: layer.h, rotation: layer.rotation };

  switch (layer.type) {
    case "rect":
      return [
        {
          kind: "rect",
          ...box,
          radius: layer.radius,
          color: layer.color,
          ...(layer.gradient ? { color2: layer.gradient.to, gradient: layer.gradient.direction } : {}),
        },
      ];
    case "text": {
      const request = fontRequestOf(layer);
      const font = request ? fonts[fontKey(request)] : undefined;
      const anchor = layer.align === "left" ? layer.x : layer.align === "center" ? layer.x + layer.w / 2 : layer.x + layer.w;

      return [
        {
          kind: "text",
          x: anchor,
          y: layer.y + layer.size * BASELINE,
          size: layer.size,
          color: layer.color,
          align: layer.align,
          maxWidth: layer.w,
          rotation: layer.rotation,
          ...(layer.letterSpacing ? { letterSpacing: (layer.letterSpacing / 100) * layer.size } : {}),
          text: fillText(layer.text, values),
          ...(font ? { font } : {}),
        },
      ];
    }
    case "image": {
      const data = layer.source.kind === "asset" ? bytes(layer.source.asset, layer.name) : values.images[layer.source.name];

      return data ? [{ kind: "image", ...box, radius: layer.radius, data }] : [];
    }
    case "gif": {
      const data = bytes(layer.asset, layer.name);

      return data ? [{ kind: "gif", ...box, radius: layer.radius, data }] : [];
    }
    case "progress": {
      const ratio = clamp01(layer.value.kind === "fixed" ? layer.value.value : (values.ratios[layer.value.name] ?? 0));
      const center: [number, number] = [layer.x + layer.w / 2, layer.y + layer.h / 2];
      const out: ScenePlanLayer[] = [];
      const ring = Math.min(layer.borderWidth, layer.w / 2, layer.h / 2);

      if (ring > 0) {
        // The border is a slightly larger rectangle under the track, so the bar's own size stays the inside.
        out.push({
          kind: "rect",
          x: layer.x - ring,
          y: layer.y - ring,
          w: layer.w + ring * 2,
          h: layer.h + ring * 2,
          radius: layer.trackRadius + ring,
          color: layer.borderColor,
          rotation: layer.rotation,
        });
      }

      out.push({ kind: "rect", ...box, radius: layer.trackRadius, color: layer.track });

      if (ratio <= 0) {
        return out;
      }

      const fillWidth = layer.w * ratio;
      const [fx, fy] = rotateAround([layer.x + fillWidth / 2, center[1]], center, layer.rotation);

      out.push({
        kind: "rect",
        x: fx - fillWidth / 2,
        y: fy - layer.h / 2,
        w: fillWidth,
        h: layer.h,
        radius: layer.radius,
        color: layer.color,
        ...(layer.gradient ? { color2: layer.gradient.to, gradient: layer.gradient.direction } : {}),
        rotation: layer.rotation,
      });

      return out;
    }
  }
}
