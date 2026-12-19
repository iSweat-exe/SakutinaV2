import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

import { loadNativeAddon, type SceneInput } from "@sakutina/native";
import { assetsOf, exampleValues, fontFamilyOf, fontKey, fontsOf, parseDesign, PROFESSIONS, VARIABLES } from "@sakutina/embed-design";

import { EMBEDS_DIRECTORY } from "@/app/embed-library.ts";
import { PROFESSIONS as GAME_PROFESSIONS } from "@/domain/professions/catalog.ts";
import { drawEmbed } from "@/domain/images/embed-library.ts";

const names = readdirSync(EMBEDS_DIRECTORY)
  .filter((file) => file.endsWith(".json"))
  .map((file) => file.slice(0, -".json".length));

function load(name: string) {
  const parsed = parseDesign(JSON.parse(readFileSync(join(EMBEDS_DIRECTORY, `${name}.json`), "utf8")));

  if (!parsed.ok) {
    throw new Error(parsed.errors.join("\n"));
  }

  const media = Object.fromEntries(
    assetsOf(parsed.design).map((asset) => [asset, new Uint8Array(readFileSync(join(EMBEDS_DIRECTORY, "media", asset)))]),
  );

  return { design: parsed.design, media };
}

test("the variable catalogue lists exactly the game's professions", () => {
  expect(PROFESSIONS.map((profession): string => profession.id)).toEqual(GAME_PROFESSIONS.map((profession) => profession.id));
  expect(VARIABLES.some((variable) => variable.name === "jobs.farming.level")).toBe(true);
});

describe("shipped designs", () => {
  test("profile-card is among them", () => {
    expect(names).toContain("profile-card");
  });

  test.each(names)("%s is valid, named after its file, and its media exist", (name) => {
    expect(load(name).design.name).toBe(name);
  });

  test.each(names)("%s only uses fonts of the Google Fonts catalogue", (name) => {
    for (const request of fontsOf(load(name).design)) {
      expect(fontFamilyOf(request.family), fontKey(request)).toBeDefined();
    }
  });
});

const native = loadNativeAddon();

// Needs `bun run native:build`; CI compiles the addon before the tests.
describe.skipIf(!native.ok)("rendering with the native addon", () => {
  const addon = native.ok ? native.addon : null;
  const renderer = { render: (input: SceneInput) => addon!.renderScene(input) };

  test("profile-card renders a PNG of its size with example values", async () => {
    const rendered = await drawEmbed(renderer, load("profile-card"), exampleValues());
    const view = new DataView(rendered.bytes.buffer, rendered.bytes.byteOffset, rendered.bytes.byteLength);

    expect(rendered.format).toBe("png");
    expect(rendered.fileName).toBe("profile-card.png");
    expect(view.getUint32(16)).toBe(700);
    expect(view.getUint32(20)).toBe(300);
  });

  test("a text layer is drawn with the font bytes it is given, and with the bundled font when they are unusable", async () => {
    const { design } = load("profile-card");
    const text = design.layers.find((layer) => layer.type === "text")!;
    const withFont = { ...design, layers: [{ ...text, font: "Silkscreen" }] };
    const fixture = new Uint8Array(
      readFileSync(join(import.meta.dir, "../../../../../packages/native/tests/fixtures/Silkscreen-Regular.ttf")),
    );
    const key = fontKey({ family: "Silkscreen", weight: 400, italic: false });
    const draw = (fonts: Record<string, Uint8Array>) => drawEmbed(renderer, { design: withFont, media: {} }, exampleValues(), fonts);
    const [plain, custom, broken] = await Promise.all([
      drawEmbed(renderer, { design: { ...design, layers: [text] }, media: {} }, exampleValues()),
      draw({ [key]: fixture }),
      draw({ [key]: new Uint8Array([1, 2, 3, 4]) }),
    ]);

    expect(Buffer.from(custom.bytes).equals(Buffer.from(plain.bytes))).toBe(false);
    expect(Buffer.from(broken.bytes).equals(Buffer.from(plain.bytes))).toBe(true);
  });

  test("a design with a GIF layer renders an animated GIF", async () => {
    const gif = Uint8Array.from(atob("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=="), (c) => c.charCodeAt(0));
    const { design } = load("profile-card");
    const animated = {
      design: {
        ...design,
        name: "anim",
        width: 200,
        height: 100,
        layers: [
          { ...design.layers[0]!, id: "g", name: "g", type: "gif" as const, x: 0, y: 0, w: 200, h: 100, radius: 0, asset: "dot.gif" },
        ],
      },
      media: { "dot.gif": gif },
    };
    const rendered = await drawEmbed(renderer, animated, exampleValues());

    expect(rendered.format).toBe("gif");
    expect(new TextDecoder().decode(rendered.bytes.slice(0, 3))).toBe("GIF");
  });
});
