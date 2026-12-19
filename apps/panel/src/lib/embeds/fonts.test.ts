import { expect, test } from "bun:test";
import type { TextLayer } from "@sakutina/embed-design";
import { FONT_RESULT_LIMIT, searchFonts, textFontStyle, weightsFor, withFont } from "./fonts";

const layer: TextLayer = {
  id: "t",
  name: "Text",
  type: "text",
  x: 0,
  y: 0,
  w: 100,
  h: 20,
  rotation: 0,
  visible: true,
  locked: false,
  text: "Hi",
  size: 16,
  color: "#ffffff",
  align: "left",
};

test("searchFonts limits the result, ranks names that start with the query first and filters by category", () => {
  const all = searchFonts("");

  expect(all.fonts).toHaveLength(FONT_RESULT_LIMIT);
  expect(all.total).toBeGreaterThan(1500);

  const roboto = searchFonts("robo");

  expect(roboto.fonts[0]?.name.toLowerCase().startsWith("robo")).toBe(true);
  expect(searchFonts("open sans").fonts.map((font) => font.name)).toContain("Open Sans");
  expect(searchFonts("zzzzzz").total).toBe(0);
  expect(searchFonts("", "monospace").fonts.every((font) => font.category === "monospace")).toBe(true);
});

test("withFont sets a Google font, snaps the weight and drops defaults", () => {
  const roboto = withFont(layer, { font: "Roboto", weight: 700, italic: true });

  expect(roboto).toMatchObject({ font: "Roboto", weight: 700, italic: true });
  // Lobster has a single weight and no italics: the request snaps to what exists.
  expect(withFont(roboto, { font: "Lobster" })).toEqual({ ...layer, font: "Lobster" });
  expect(withFont(roboto, { weight: 400, italic: false })).toEqual({ ...layer, font: "Roboto" });
});

test("withFont with no font (or an unknown one) returns to the bundled font", () => {
  const roboto = withFont(layer, { font: "Roboto", weight: 700 });

  expect("font" in withFont(roboto, { font: null })).toBe(false);
  expect("weight" in withFont(roboto, { font: null })).toBe(false);
  expect("font" in withFont(layer, { font: "Nope Nope" })).toBe(false);
});

test("textFontStyle falls back to Geist", () => {
  expect(textFontStyle(layer)).toEqual({ fontFamily: "var(--font-geist), sans-serif", fontWeight: 400, fontStyle: "normal" });
  expect(textFontStyle({ font: "Roboto", weight: 700, italic: true })).toEqual({
    fontFamily: "'Roboto', var(--font-geist), sans-serif",
    fontWeight: 700,
    fontStyle: "italic",
  });
});

test("weightsFor offers the italic weights only when the family has italics", () => {
  expect(weightsFor({ name: "X", category: "serif", weights: [400, 700], italicWeights: [] }, true)).toEqual([400, 700]);
  expect(weightsFor({ name: "X", category: "serif", weights: [400, 700], italicWeights: [400] }, true)).toEqual([400]);
});
