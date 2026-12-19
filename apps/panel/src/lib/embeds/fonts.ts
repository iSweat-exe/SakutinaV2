import {
  DEFAULT_WEIGHT,
  GOOGLE_FONTS,
  fontFamilyOf,
  nearestWeight,
  type FontCategory,
  type FontFamily,
  type TextLayer,
} from "@sakutina/embed-design";

/** The picker shows at most this many families at once: the catalogue has about two thousand. */
export const FONT_RESULT_LIMIT = 48;

export const FONT_CATEGORIES: ReadonlyArray<readonly [FontCategory | "all", string]> = [
  ["all", "All"],
  ["sans-serif", "Sans serif"],
  ["serif", "Serif"],
  ["display", "Display"],
  ["handwriting", "Handwriting"],
  ["monospace", "Monospace"],
];

export type FontSearch = Readonly<{ fonts: readonly FontFamily[]; total: number }>;

/** Families whose name contains every word of the query (case-insensitive), names that start with it first. */
export function searchFonts(query: string, category: FontCategory | "all" = "all", limit = FONT_RESULT_LIMIT): FontSearch {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = GOOGLE_FONTS.filter(
    (family) => (category === "all" || family.category === category) && words.every((word) => family.name.toLowerCase().includes(word)),
  );
  const start = query.trim().toLowerCase();
  const ranked = start
    ? [
        ...matches.filter((family) => family.name.toLowerCase().startsWith(start)),
        ...matches.filter((family) => !family.name.toLowerCase().startsWith(start)),
      ]
    : matches;

  return { fonts: ranked.slice(0, limit), total: matches.length };
}

const WEIGHT_NAMES: Readonly<Record<number, string>> = {
  100: "Thin",
  200: "Extra light",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "Semi bold",
  700: "Bold",
  800: "Extra bold",
  900: "Black",
};

export const weightLabel = (weight: number): string => `${WEIGHT_NAMES[weight] ?? "Weight"} (${weight})`;

/** CSS font properties of a text layer: the Google font first, the bundled Geist as the fallback (as in the engine). */
export function textFontStyle(layer: Pick<TextLayer, "font" | "weight" | "italic">): {
  fontFamily: string;
  fontWeight: number;
  fontStyle: "normal" | "italic";
} {
  return {
    fontFamily: layer.font ? `'${layer.font}', var(--font-geist), sans-serif` : "var(--font-geist), sans-serif",
    fontWeight: layer.weight ?? DEFAULT_WEIGHT,
    fontStyle: layer.italic ? "italic" : "normal",
  };
}

/** The layer with its font changed; the weight snaps to one the family has, and defaults are not written to the design. */
export function withFont<T extends TextLayer>(layer: T, change: Readonly<{ font?: string | null; weight?: number; italic?: boolean }>): T {
  const { font: _font, weight: _weight, italic: _italic, ...rest } = layer;
  const font = change.font === undefined ? layer.font : (change.font ?? undefined);
  const family = font ? fontFamilyOf(font) : undefined;

  if (!font || !family) {
    return rest as T;
  }

  const wantsItalic = change.italic ?? layer.italic ?? false;
  const italic = wantsItalic && family.italicWeights.length > 0;
  const weight = nearestWeight(family, change.weight ?? layer.weight ?? DEFAULT_WEIGHT, italic);

  return { ...rest, font, ...(weight !== DEFAULT_WEIGHT ? { weight } : {}), ...(italic ? { italic: true } : {}) } as T;
}

/** Weights the picker offers for a family, for the upright or italic cut. */
export const weightsFor = (family: FontFamily, italic: boolean): readonly number[] =>
  italic && family.italicWeights.length > 0 ? family.italicWeights : family.weights;
