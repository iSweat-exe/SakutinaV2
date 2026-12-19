import { describe, expect, test } from "bun:test";

import {
  composeDesign,
  DESIGN_VERSION,
  designWarnings,
  exampleValues,
  fillText,
  parseDesign,
  placeholdersOf,
  variablesUsed,
  VARIABLES,
  type EmbedDesign,
} from "./index.ts";

const base = { rotation: 0, visible: true, locked: false } as const;

function design(layers: EmbedDesign["layers"], extra: Partial<EmbedDesign> = {}): EmbedDesign {
  return {
    version: DESIGN_VERSION,
    name: "test",
    width: 200,
    height: 100,
    background: { kind: "color", color: "#101010" },
    layers,
    ...extra,
  };
}

describe("parseDesign", () => {
  test("round-trips a valid design", () => {
    const valid = design([
      {
        ...base,
        id: "a",
        name: "Title",
        type: "text",
        x: 10,
        y: 10,
        w: 100,
        h: 24,
        text: "Hi {{member.displayName}}",
        size: 20,
        color: "#ffffff",
        align: "left",
      },
      {
        ...base,
        id: "b",
        name: "Bar",
        type: "progress",
        x: 10,
        y: 60,
        w: 100,
        h: 10,
        value: { kind: "variable", name: "activity.progress" },
        color: "#00ff00",
        track: "#333333",
        radius: 5,
      },
    ]);

    expect(parseDesign(JSON.parse(JSON.stringify(valid)))).toEqual({ ok: true, design: valid });
  });

  test("rejects unknown fields, unsafe names and relative media paths", () => {
    const bad = {
      ...design([]),
      name: "../etc",
      surprise: true,
      background: { kind: "asset", asset: "../secret.png" },
    };
    const result = parseDesign(bad);

    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors.join("\n")).toMatch(/unknown field "surprise"/);
    expect(result.ok ? [] : result.errors.join("\n")).toMatch(/design\.name/);
    expect(result.ok ? [] : result.errors.join("\n")).toMatch(/background\.asset/);
  });

  test("rejects limits: size, layer count, text length, variables, duplicate ids", () => {
    const rect = (id: string) => ({
      ...base,
      id,
      name: id,
      type: "rect" as const,
      x: 0,
      y: 0,
      w: 5,
      h: 5,
      color: "#000000",
      radius: 0,
      gradient: null,
    });
    const text = {
      ...base,
      id: "t",
      name: "t",
      type: "text" as const,
      x: 0,
      y: 0,
      w: 5,
      h: 5,
      text: "x".repeat(501),
      size: 10,
      color: "#000000",
      align: "left" as const,
    };
    const errors = (value: unknown) =>
      (() => {
        const r = parseDesign(value);
        return r.ok ? [] : r.errors;
      })().join("\n");

    expect(errors({ ...design([]), width: 8 })).toMatch(/design\.width/);
    expect(errors({ ...design(Array.from({ length: 65 }, (_, i) => rect(`r${i}`))) })).toMatch(/at most 64/);
    expect(errors(design([text]))).toMatch(/layers\[0\]\.text/);
    expect(errors(design([{ ...text, text: "{{nope}}" }]))).toMatch(/unknown variable/);
    expect(errors(design([{ ...text, text: "{{member.avatar}}" }]))).toMatch(/image variable/);
    expect(errors(design([rect("same"), rect("same")]))).toMatch(/duplicate id/);
    expect(errors(design([{ ...rect("g"), type: "gif", asset: "a.png", radius: 0 } as never]))).toMatch(/needs a \.gif/);
    expect(errors({ ...design([]), version: 2 })).toMatch(/version/);
  });

  test("an image source variable and a progress variable must have the right type", () => {
    const image = {
      ...base,
      id: "i",
      name: "i",
      type: "image" as const,
      x: 0,
      y: 0,
      w: 5,
      h: 5,
      radius: 0,
      source: { kind: "variable" as const, name: "economy.wallet" },
    };
    const result = parseDesign(design([image]));

    expect(result.ok).toBe(false);
  });
});

describe("variables", () => {
  test("every catalogue entry has an example value of its type", () => {
    const values = exampleValues();

    for (const variable of VARIABLES) {
      if (variable.type === "image") expect(values.images[variable.name]?.byteLength).toBeGreaterThan(50);
      else if (variable.type === "ratio") expect(values.ratios[variable.name]).toBeGreaterThanOrEqual(0);
      else expect(values.text[variable.name]).toBeTruthy();
    }

    expect(new Set(VARIABLES.map((v) => v.name)).size).toBe(VARIABLES.length);
  });

  test("fillText resolves texts and prints ratios as percentages", () => {
    const values = { text: { "a.b": "Mika" }, ratios: { "r.x": 0.456 } };

    expect(fillText("Hi {{ a.b }} {{r.x}} [{{unknown}}]", values)).toBe("Hi Mika 46 % []");
    expect(placeholdersOf("{{a}} {{b}} {{a}}")).toEqual(["a", "b"]);
  });

  test("variablesUsed lists only what visible layers read", () => {
    const used = variablesUsed(
      design([
        {
          ...base,
          id: "a",
          name: "a",
          type: "text",
          x: 0,
          y: 0,
          w: 5,
          h: 5,
          text: "{{economy.bank}}",
          size: 10,
          color: "#000000",
          align: "left",
        },
        {
          ...base,
          visible: false,
          id: "b",
          name: "b",
          type: "image",
          x: 0,
          y: 0,
          w: 5,
          h: 5,
          radius: 0,
          source: { kind: "variable", name: "member.avatar" },
        },
      ]),
    );

    expect([...used]).toEqual(["economy.bank"]);
  });
});

describe("composeDesign", () => {
  const values = exampleValues();

  test("text gets its baseline, anchor and filled variables", () => {
    const { scene } = composeDesign(
      design([
        {
          ...base,
          id: "a",
          name: "a",
          type: "text",
          x: 10,
          y: 20,
          w: 100,
          h: 24,
          text: "{{member.displayName}}",
          size: 20,
          color: "#ffffff",
          align: "right",
        },
      ]),
      values,
      {},
    );

    expect(scene.layers[0]).toMatchObject({ kind: "text", x: 110, y: 38, text: "Mika", maxWidth: 100, align: "right" });
  });

  test("hidden layers and missing media are skipped, with a warning for the media", () => {
    const result = composeDesign(
      design([
        { ...base, visible: false, id: "a", name: "a", type: "rect", x: 0, y: 0, w: 5, h: 5, color: "#000000", radius: 0, gradient: null },
        { ...base, id: "b", name: "Logo", type: "image", x: 0, y: 0, w: 5, h: 5, radius: 0, source: { kind: "asset", asset: "logo.png" } },
      ]),
      values,
      {},
    );

    expect(result.scene.layers).toHaveLength(0);
    expect(result.warnings).toEqual(['Logo: media "logo.png" is missing']);
  });

  test("a progress bar is a track plus a fill proportional to the ratio", () => {
    const { scene } = composeDesign(
      design([
        {
          ...base,
          id: "p",
          name: "p",
          type: "progress",
          x: 10,
          y: 10,
          w: 100,
          h: 10,
          value: { kind: "fixed", value: 0.25 },
          color: "#00ff00",
          track: "#333333",
          radius: 5,
        },
      ]),
      values,
      {},
    );

    expect(scene.layers.map((layer) => [layer.color, layer.w])).toEqual([
      ["#333333", 100],
      ["#00ff00", 25],
    ]);
    expect(
      composeDesign(
        design([
          {
            ...base,
            id: "p",
            name: "p",
            type: "progress",
            x: 0,
            y: 0,
            w: 100,
            h: 10,
            value: { kind: "fixed", value: 0 },
            color: "#00ff00",
            track: "#333333",
            radius: 5,
          },
        ]),
        values,
        {},
      ).scene.layers,
    ).toHaveLength(1);
  });

  test("a rotated progress fill keeps its place along the rotated bar", () => {
    const { scene } = composeDesign(
      design([
        {
          ...base,
          rotation: 90,
          id: "p",
          name: "p",
          type: "progress",
          x: 0,
          y: 45,
          w: 100,
          h: 10,
          value: { kind: "fixed", value: 0.5 },
          color: "#00ff00",
          track: "#333333",
          radius: 0,
        },
      ]),
      values,
      {},
    );
    const fill = scene.layers[1]!;

    // Bar center (50, 50); fill center starts 25 left of it and, turned 90° clockwise, ends 25 above.
    expect((fill.x ?? 0) + (fill.w ?? 0) / 2).toBeCloseTo(50);
    expect((fill.y ?? 0) + (fill.h ?? 0) / 2).toBeCloseTo(25);
    expect(fill.rotation).toBe(90);
  });

  test("a gif layer or a gif background makes the output a gif", () => {
    const gif = { ...base, id: "g", name: "g", type: "gif" as const, x: 0, y: 0, w: 5, h: 5, radius: 0, asset: "a.gif" };

    expect(composeDesign(design([gif]), values, { "a.gif": new Uint8Array([1]) }).format).toBe("gif");
    expect(
      composeDesign(design([], { background: { kind: "asset", asset: "b.gif" } }), values, { "b.gif": new Uint8Array([1]) }).format,
    ).toBe("gif");
    expect(composeDesign(design([]), values, {}).format).toBe("png");
  });

  test("designWarnings flags an animated canvas beyond 512 px", () => {
    const gif = { ...base, id: "g", name: "g", type: "gif" as const, x: 0, y: 0, w: 5, h: 5, radius: 0, asset: "a.gif" };

    expect(designWarnings(design([gif], { width: 800 }))).toHaveLength(1);
    expect(designWarnings(design([gif]))).toHaveLength(0);
  });
});
