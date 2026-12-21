import { describe, expect, test } from "bun:test";

import {
  assetsOf,
  composeDesign,
  countLayers,
  isAnimated,
  LIMITS,
  DESIGN_VERSION,
  designWarnings,
  exampleValues,
  fillText,
  fontsOf,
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
        trackRadius: 5,
        borderWidth: 0,
        borderColor: "#ffffff",
        gradient: null,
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
          trackRadius: 5,
          borderWidth: 0,
          borderColor: "#ffffff",
          gradient: null,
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
            trackRadius: 5,
            borderWidth: 0,
            borderColor: "#ffffff",
            gradient: null,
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
          trackRadius: 0,
          borderWidth: 0,
          borderColor: "#ffffff",
          gradient: null,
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

const rectAt = (id: string, x: number, y: number, w = 10, h = 10) =>
  ({ ...base, id, name: id, type: "rect", x, y, w, h, color: "#ff0000", radius: 0, gradient: null }) as const;

const groupOf = (id: string, children: EmbedDesign["layers"], box = { x: 0, y: 0, w: 100, h: 100 }, rotation = 0) =>
  ({ ...base, rotation, id, name: id, type: "group", ...box, children }) as const;

describe("groups", () => {
  test("a nested group round-trips and counts toward the layer cap", () => {
    const tree = design([groupOf("outer", [rectAt("a", 1, 1), groupOf("inner", [rectAt("b", 2, 2)])])]);

    expect(parseDesign(JSON.parse(JSON.stringify(tree)))).toEqual({ ok: true, design: tree });
    expect(countLayers(tree.layers)).toBe(4);
  });

  test("rejects too deep groups, duplicate ids across levels and more than 64 layers in total", () => {
    let deep = groupOf("g0", [rectAt("leaf", 0, 0)]) as EmbedDesign["layers"][number];

    for (let level = 1; level <= LIMITS.maxGroupDepth; level += 1) {
      deep = groupOf(`g${level}`, [deep]);
    }

    expect(parseDesign(design([deep])).ok).toBe(false);
    expect(parseDesign(design([rectAt("same", 0, 0), groupOf("g", [rectAt("same", 1, 1)])])).ok).toBe(false);

    const many = Array.from({ length: LIMITS.maxLayers }, (_, index) => rectAt(`r${index}`, 0, 0));

    expect(parseDesign(design([...many.slice(0, 63), groupOf("g", [rectAt("extra", 0, 0)])])).ok).toBe(false);
    expect(parseDesign(design(many)).ok).toBe(true);
  });

  test("a group needs a list of children and refuses unknown fields", () => {
    expect(parseDesign(design([{ ...groupOf("g", []), children: "no" } as never])).ok).toBe(false);
    expect(parseDesign(design([{ ...groupOf("g", []), color: "#000000" } as never])).ok).toBe(false);
  });

  test("assets, animation and variables are found inside groups, and hidden groups hide their children", () => {
    const gif = { ...base, id: "g", name: "g", type: "gif", x: 0, y: 0, w: 5, h: 5, radius: 0, asset: "a.gif" } as const;
    const text = {
      ...base,
      id: "t",
      name: "t",
      type: "text",
      x: 0,
      y: 0,
      w: 50,
      h: 20,
      text: "{{economy.wallet}}",
      size: 16,
      color: "#ffffff",
      align: "left",
    } as const;
    const tree = design([groupOf("g1", [gif, text])]);

    expect(assetsOf(tree)).toEqual(["a.gif"]);
    expect(isAnimated(tree)).toBe(true);
    expect([...variablesUsed(tree)]).toEqual(["economy.wallet"]);

    const hidden = design([{ ...groupOf("g1", [gif, text]), visible: false }]);

    expect(isAnimated(hidden)).toBe(false);
    expect(variablesUsed(hidden).size).toBe(0);
    expect(composeDesign(hidden, exampleValues(), { "a.gif": new Uint8Array([1]) }).scene.layers).toHaveLength(0);
  });

  test("children are flattened to the canvas: offset by the group, then turned around its center", () => {
    const moved = composeDesign(
      design([groupOf("g", [rectAt("a", 10, 20, 10, 10)], { x: 100, y: 50, w: 40, h: 40 })]),
      exampleValues(),
      {},
    );

    expect(moved.scene.layers[0]).toMatchObject({ x: 110, y: 70, w: 10, h: 10, rotation: 0 });

    // Group center (20, 20); a child centered at (5, 20) lies 15 left of it. Turned 90° clockwise it ends 15 above.
    const turned = composeDesign(
      design([groupOf("g", [rectAt("a", 0, 15, 10, 10)], { x: 0, y: 0, w: 40, h: 40 }, 90)]),
      exampleValues(),
      {},
    );
    const child = turned.scene.layers[0]!;

    expect((child.x ?? 0) + (child.w ?? 0) / 2).toBeCloseTo(20);
    expect((child.y ?? 0) + (child.h ?? 0) / 2).toBeCloseTo(5);
    expect(child.rotation).toBe(90);
  });

  test("nested groups compose their transforms", () => {
    const inner = groupOf("in", [rectAt("a", 0, 0, 10, 10)], { x: 5, y: 5, w: 20, h: 20 });
    const outer = groupOf("out", [inner], { x: 100, y: 100, w: 50, h: 50 });

    expect(composeDesign(design([outer]), exampleValues(), {}).scene.layers[0]).toMatchObject({ x: 105, y: 105 });
  });
});

describe("decimals and progress options", () => {
  test("accepts finite decimal coordinates and sizes", () => {
    const result = parseDesign(design([rectAt("a", 1.1, 2.25, 10.5, 3.333)]));

    expect(result.ok).toBe(true);
    expect(parseDesign(design([rectAt("a", Number.NaN, 0)])).ok).toBe(false);
    expect(parseDesign(design([rectAt("a", 0, 0, Number.POSITIVE_INFINITY)])).ok).toBe(false);
  });

  const bar = {
    ...base,
    id: "p",
    name: "p",
    type: "progress",
    x: 10,
    y: 10,
    w: 100,
    h: 10,
    value: { kind: "fixed", value: 0.5 },
    color: "#00ff00",
    track: "#333333",
    radius: 2,
    trackRadius: 6,
    borderWidth: 2,
    borderColor: "#ffffff",
    gradient: { to: "#0000ff", direction: "horizontal" },
  } as const;

  test("a file without the newer progress options still parses, with plain defaults", () => {
    const legacy: Record<string, unknown> = { ...bar };

    for (const key of ["trackRadius", "borderWidth", "borderColor", "gradient"]) delete legacy[key];

    const result = parseDesign({ ...design([]), layers: [legacy] });

    expect(result).toMatchObject({ ok: true, design: { layers: [{ trackRadius: 2, borderWidth: 0, gradient: null }] } });
  });

  test("a progress bar draws its border, separate radii and a gradient fill", () => {
    const { scene } = composeDesign(design([bar]), exampleValues(), {});

    expect(scene.layers).toHaveLength(3);
    expect(scene.layers[0]).toMatchObject({ color: "#ffffff", x: 8, y: 8, w: 104, h: 14, radius: 8 });
    expect(scene.layers[1]).toMatchObject({ color: "#333333", radius: 6, w: 100 });
    expect(scene.layers[2]).toMatchObject({ color: "#00ff00", color2: "#0000ff", gradient: "horizontal", radius: 2, w: 50 });
  });
});

describe("groups and fonts", () => {
  test("fontsOf and composeDesign reach text layers inside groups", () => {
    const text = {
      ...base,
      id: "t",
      name: "t",
      type: "text",
      x: 0,
      y: 0,
      w: 50,
      h: 20,
      text: "Hi",
      size: 16,
      color: "#ffffff",
      align: "left",
      font: "Roboto",
      weight: 700,
      italic: false,
    } as const;
    const tree = design([groupOf("g", [text])]);

    expect(fontsOf(tree).map((request) => request.family)).toEqual(["Roboto"]);
    expect(composeDesign(tree, exampleValues(), {}).scene.layers).toHaveLength(1);
  });
});

describe("letter spacing", () => {
  const text = {
    ...base,
    id: "t",
    name: "t",
    type: "text",
    x: 0,
    y: 0,
    w: 80,
    h: 20,
    text: "Hi",
    size: 20,
    color: "#ffffff",
    align: "left",
  } as const;

  test("is a percentage of the size, sent to the engine in pixels, and absent when 0", () => {
    const spaced = composeDesign(design([{ ...text, letterSpacing: -5 }]), exampleValues(), {}).scene.layers[0];
    const plain = composeDesign(design([text]), exampleValues(), {}).scene.layers[0];

    expect(spaced?.letterSpacing).toBeCloseTo(-1);
    expect(plain && "letterSpacing" in plain).toBe(false);
  });

  test("is validated and a zero is not stored", () => {
    const parse = (letterSpacing: unknown) => parseDesign(JSON.parse(JSON.stringify(design([{ ...text, letterSpacing } as never]))));

    expect(parse(12).ok).toBe(true);
    expect(parse(300).ok).toBe(false);
    expect(parse("wide").ok).toBe(false);
    expect(JSON.stringify(parse(0))).not.toContain("letterSpacing");
  });
});
