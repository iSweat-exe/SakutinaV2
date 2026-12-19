import { describe, expect, test } from "bun:test";

import {
  composeDesign,
  DESIGN_VERSION,
  exampleValues,
  FONT_NAME_PATTERN,
  fontCssUrl,
  fontFamilyOf,
  fontKey,
  fontsOf,
  GOOGLE_FONTS,
  nearestWeight,
  parseDesign,
  type EmbedDesign,
} from "./index.ts";

function text(extra: Record<string, unknown> = {}, visible = true): Record<string, unknown> {
  return {
    id: `t${Math.random().toString(36).slice(2, 8)}`,
    name: "Text",
    type: "text",
    x: 0,
    y: 0,
    w: 100,
    h: 20,
    rotation: 0,
    visible,
    locked: false,
    text: "Hi",
    size: 16,
    color: "#ffffff",
    align: "left",
    ...extra,
  };
}

const raw = (layers: unknown[]): unknown => ({
  version: DESIGN_VERSION,
  name: "fonts",
  width: 200,
  height: 100,
  background: { kind: "color", color: "#000000" },
  layers,
});

function parsed(layers: unknown[]): EmbedDesign {
  const result = parseDesign(raw(layers));

  if (!result.ok) {
    throw new Error(result.errors.join("; "));
  }

  return result.design;
}

describe("Google Fonts catalogue", () => {
  test("lists the families with safe names, known categories and weights", () => {
    expect(GOOGLE_FONTS.length).toBeGreaterThan(1500);
    expect(GOOGLE_FONTS.every((family) => FONT_NAME_PATTERN.test(family.name))).toBe(true);
    expect(GOOGLE_FONTS.every((family) => family.weights.length > 0 && family.weights.every((weight) => weight % 100 === 0))).toBe(true);
    expect(fontFamilyOf("roboto")?.name).toBe("Roboto");
    expect(fontFamilyOf("Not A Real Font")).toBeUndefined();
  });

  test("nearestWeight picks an available weight", () => {
    const family = { name: "X", category: "serif", weights: [400, 700], italicWeights: [400] } as const;

    expect(nearestWeight(family, 600, false)).toBe(700);
    expect(nearestWeight(family, 900, true)).toBe(400);
  });
});

describe("text layer fonts", () => {
  test("accepts a font, weight and italic and keeps them", () => {
    const [layer] = parsed([text({ font: "Open Sans", weight: 700, italic: true })]).layers;

    expect(layer).toMatchObject({ font: "Open Sans", weight: 700, italic: true });
  });

  test("a text without a font stays valid and has no font fields", () => {
    const [layer] = parsed([text()]).layers;

    expect(layer && "font" in layer).toBe(false);
  });

  test("rejects unsafe names, long names and bad weights", () => {
    for (const extra of [
      { font: "../etc/passwd" },
      { font: "Roboto&family=Evil" },
      { font: "A".repeat(61) },
      { font: "" },
      { font: "Roboto", weight: 450 },
      { font: "Roboto", weight: 1000 },
      { font: "Roboto", italic: "yes" },
    ]) {
      expect(parseDesign(raw([text(extra)])).ok).toBe(false);
    }
  });

  test("fontsOf lists each font used by a visible text once", () => {
    const design = parsed([
      text({ font: "Roboto", weight: 700 }),
      text({ font: "Roboto", weight: 700 }),
      text({ font: "Lobster" }),
      text({ font: "Hidden Font" }, false),
      text(),
    ]);

    expect(fontsOf(design).map(fontKey)).toEqual(["Roboto:700", "Lobster:400"]);
  });

  test("composeDesign attaches the loaded font bytes to the text only", () => {
    const design = parsed([text({ font: "Lobster" }), text()]);
    const bytes = new Uint8Array([1, 2, 3]);
    const { scene } = composeDesign(design, exampleValues(), {}, { "Lobster:400": bytes });

    expect(scene.layers[0]?.font).toBe(bytes);
    expect(scene.layers[1]?.font).toBeUndefined();
    expect(composeDesign(design, exampleValues(), {}).scene.layers[0]?.font).toBeUndefined();
  });
});

describe("fontCssUrl", () => {
  test("asks for the ital axis only when the family has italics", () => {
    expect(fontCssUrl({ family: "Roboto", weight: 700, italic: true })).toBe(
      "https://fonts.googleapis.com/css2?family=Roboto:ital,wght@1,700",
    );
    expect(fontCssUrl({ family: "Lobster", weight: 400, italic: false })).toBe("https://fonts.googleapis.com/css2?family=Lobster:wght@400");
    expect(fontCssUrl({ family: "Open Sans", weight: 400, italic: false }, { text: "Open Sans", swap: true })).toContain(
      "family=Open+Sans:ital,wght@0,400&text=Open%20Sans&display=swap",
    );
  });
});
