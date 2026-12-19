/** One family of the Google Fonts catalogue, as stored in `packages/embed-design/src/google-fonts.json`. */
export type CatalogueRow = readonly [name: string, category: string, weights: readonly number[], italicWeights: readonly number[]];

const CATEGORIES: Readonly<Record<string, string>> = {
  SANS_SERIF: "sans-serif",
  SERIF: "serif",
  DISPLAY: "display",
  HANDWRITING: "handwriting",
  MONOSPACE: "monospace",
};

/**
 * Reads one `METADATA.pb` of the google/fonts repository (protobuf text format) and keeps what the editor needs: the
 * family name, its category and the weights (multiples of 100) it offers, upright and italic. A variable font offers every
 * hundred inside its `wght` axis. Returns `null` for a file that is not a usable family.
 */
export function parseFontMetadata(text: string): CatalogueRow | null {
  const name = /^name: "([^"]+)"/m.exec(text)?.[1];
  const category = CATEGORIES[/^category: "([A-Z_]+)"/m.exec(text)?.[1] ?? ""];

  if (!name || !category) {
    return null;
  }

  const upright = new Set<number>();
  const italic = new Set<number>();

  for (const block of text.matchAll(/^fonts \{\n([\s\S]*?)^\}/gm)) {
    const style = /style: "(\w+)"/.exec(block[1] ?? "")?.[1];
    const weight = Number(/weight: (\d+)/.exec(block[1] ?? "")?.[1]);

    if (Number.isInteger(weight) && weight % 100 === 0 && weight >= 100 && weight <= 900) {
      (style === "italic" ? italic : upright).add(weight);
    }
  }

  const axis = /^axes \{\n\s*tag: "wght"\n\s*min_value: ([\d.]+)\n\s*max_value: ([\d.]+)/m.exec(text);

  if (axis) {
    const [min, max] = [Number(axis[1]), Number(axis[2])];
    const range = [100, 200, 300, 400, 500, 600, 700, 800, 900].filter((weight) => weight >= min && weight <= max);

    range.forEach((weight) => upright.add(weight));

    if (italic.size > 0) {
      range.forEach((weight) => italic.add(weight));
    }
  }

  if (upright.size === 0) {
    return null;
  }

  const sorted = (set: ReadonlySet<number>): number[] => [...set].sort((a, b) => a - b);

  return [name, category, sorted(upright), sorted(italic)];
}
