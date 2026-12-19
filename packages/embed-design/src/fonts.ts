import catalogue from "./google-fonts.json" with { type: "json" };

import { flattenLayers, type EmbedDesign } from "./design.ts";

/** Google Fonts family names are plain words: letters, digits and spaces. Strict because the name ends up in a download URL. */
export const FONT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ]{0,59}$/;

export const FONT_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
export const DEFAULT_WEIGHT = 400;

export type FontCategory = "sans-serif" | "serif" | "display" | "handwriting" | "monospace";

export type FontFamily = Readonly<{
  name: string;
  category: FontCategory;
  weights: readonly number[];
  italicWeights: readonly number[];
}>;

/** Frozen copy of the Google Fonts catalogue (names and weights only), refreshed by `bun run embed fonts-update`. */
export const GOOGLE_FONTS: readonly FontFamily[] = (
  catalogue.fonts as unknown as readonly (readonly [string, string, number[], number[]])[]
).map(([name, category, weights, italicWeights]) => ({ name, category: category as FontCategory, weights, italicWeights }));

const BY_NAME = new Map(GOOGLE_FONTS.map((family) => [family.name.toLowerCase(), family]));

/** The catalogue entry for a family name (case-insensitive), or `undefined` for a name Google Fonts does not offer. */
export const fontFamilyOf = (name: string): FontFamily | undefined => BY_NAME.get(name.toLowerCase());

/** A font a text layer asks for. */
export type FontRequest = Readonly<{ family: string; weight: number; italic: boolean }>;

/** Stable key of a request, used by the media maps of the bot and the editor. */
export const fontKey = ({ family, weight, italic }: FontRequest): string => `${family}:${weight}${italic ? "i" : ""}`;

/** Font bytes (TTF) by `fontKey`; a missing entry means the bundled font is drawn instead. */
export type FontFiles = Readonly<Record<string, Uint8Array | undefined>>;

/** The font of a text layer, or `null` for the bundled default (Geist). */
export function fontRequestOf(
  layer: Readonly<{ font?: string | undefined; weight?: number | undefined; italic?: boolean | undefined }>,
): FontRequest | null {
  return layer.font ? { family: layer.font, weight: layer.weight ?? DEFAULT_WEIGHT, italic: layer.italic ?? false } : null;
}

/** Every distinct font the visible text layers of a design use: the only ones worth loading to render it. */
export function fontsOf(design: EmbedDesign): readonly FontRequest[] {
  const found = new Map<string, FontRequest>();

  for (const layer of flattenLayers(design.layers)) {
    const request = layer.type === "text" && layer.visible ? fontRequestOf(layer) : null;

    if (request) {
      found.set(fontKey(request), request);
    }
  }

  return [...found.values()];
}

/** The weight of the family closest to `weight` (italic when the family has italics at all), so a request is always satisfiable. */
export function nearestWeight(family: FontFamily, weight: number, italic: boolean): number {
  const available = italic && family.italicWeights.length > 0 ? family.italicWeights : family.weights;

  return available.reduce(
    (best, candidate) => (Math.abs(candidate - weight) < Math.abs(best - weight) ? candidate : best),
    available[0] ?? DEFAULT_WEIGHT,
  );
}

const CSS_ORIGIN = "https://fonts.googleapis.com/css2";

/**
 * URL of the Google Fonts CSS API for one font: `ital,wght@1,700` only for families that have italics, `wght@700` otherwise.
 * Used by the bot (with a TTF-serving user agent) and by the editor's browser preview, so both ask for the same font.
 * `text` limits the font to the letters needed, for tiny name previews.
 */
export function fontCssUrl(request: FontRequest, options: Readonly<{ text?: string; swap?: boolean }> = {}): string {
  const family = encodeURIComponent(request.family).replaceAll("%20", "+");
  const hasItalics = (fontFamilyOf(request.family)?.italicWeights.length ?? 0) > 0;
  const axis = hasItalics ? `:ital,wght@${request.italic ? 1 : 0},${request.weight}` : `:wght@${request.weight}`;
  const extra = `${options.text ? `&text=${encodeURIComponent(options.text)}` : ""}${options.swap ? "&display=swap" : ""}`;

  return `${CSS_ORIGIN}?family=${family}${axis}${extra}`;
}
