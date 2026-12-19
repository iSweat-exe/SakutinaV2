import { expect, test } from "bun:test";

import { parseFontMetadata } from "../lib/google-fonts-metadata.ts";
import { serializeCatalogue } from "../lib/google-fonts-update.ts";

const variable = `name: "Roboto"
designer: "Christian Robertson"
license: "OFL"
category: "SANS_SERIF"
fonts {
  name: "Roboto"
  style: "normal"
  weight: 400
  filename: "Roboto[wdth,wght].ttf"
}
fonts {
  name: "Roboto"
  style: "italic"
  weight: 400
  filename: "Roboto-Italic[wdth,wght].ttf"
}
axes {
  tag: "wdth"
  min_value: 75.0
  max_value: 100.0
}
axes {
  tag: "wght"
  min_value: 100.0
  max_value: 900.0
}
`;

const statics = `name: "Lobster"
category: "DISPLAY"
fonts {
  name: "Lobster"
  style: "normal"
  weight: 400
}
`;

test("a variable family offers every hundred of its weight axis, with italics when it has an italic file", () => {
  expect(parseFontMetadata(variable)).toEqual([
    "Roboto",
    "sans-serif",
    [100, 200, 300, 400, 500, 600, 700, 800, 900],
    [100, 200, 300, 400, 500, 600, 700, 800, 900],
  ]);
});

test("a static family offers the weights of its files", () => {
  expect(parseFontMetadata(statics)).toEqual(["Lobster", "display", [400], []]);
  expect(
    parseFontMetadata(
      `name: "X"\ncategory: "SERIF"\nfonts {\n  style: "normal"\n  weight: 350\n}\nfonts {\n  style: "italic"\n  weight: 700\n}\n`,
    ),
  ).toBeNull();
});

test("a file that is not a usable family is ignored", () => {
  expect(parseFontMetadata("")).toBeNull();
  expect(parseFontMetadata(`name: "NoCategory"\nfonts {\n  style: "normal"\n  weight: 400\n}\n`)).toBeNull();
});

test("the catalogue is written one family per line", () => {
  const text = serializeCatalogue([["Lobster", "display", [400], []]], "2026-01-01");

  expect(text).toBe('{"updated":"2026-01-01","fonts":[\n["Lobster","display",[400],[]]\n]}\n');
  expect(JSON.parse(text).fonts).toHaveLength(1);
});
