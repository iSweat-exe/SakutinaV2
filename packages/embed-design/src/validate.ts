import {
  ASSET_PATTERN,
  COLOR_PATTERN,
  DESIGN_VERSION,
  LIMITS,
  NAME_PATTERN,
  isAnimated,
  isGifAsset,
  type Background,
  type EmbedDesign,
  type Gradient,
  type ImageSource,
  type Layer,
  type ProgressValue,
} from "./design.ts";
import { FONT_NAME_PATTERN, FONT_WEIGHTS } from "./fonts.ts";
import { placeholdersOf, variableOf, type VariableType } from "./variables.ts";

export type ParseResult = Readonly<{ ok: true; design: EmbedDesign }> | Readonly<{ ok: false; errors: readonly string[] }>;

const ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

type Raw = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);

/** Collects readable errors with their path instead of stopping at the first. */
class Checker {
  readonly errors: string[] = [];

  fail(path: string, message: string): void {
    if (this.errors.length < 30) {
      this.errors.push(`${path}: ${message}`);
    }
  }

  /** Rejects unknown keys: a typo in a hand-edited file should not be silently ignored. */
  keys(path: string, raw: Raw, allowed: readonly string[]): void {
    for (const key of Object.keys(raw)) {
      if (!allowed.includes(key)) {
        this.fail(path, `unknown field "${key}"`);
      }
    }
  }

  number(path: string, raw: Raw, key: string, min: number, max: number, integer = false): number {
    const value = raw[key];

    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      this.fail(`${path}.${key}`, `must be ${integer ? "an integer" : "a number"} from ${min} to ${max}`);
      return min;
    }

    return value;
  }

  boolean(path: string, raw: Raw, key: string): boolean {
    const value = raw[key];

    if (typeof value !== "boolean") {
      this.fail(`${path}.${key}`, "must be true or false");
      return false;
    }

    return value;
  }

  string(path: string, raw: Raw, key: string, max: number, pattern?: RegExp, label = "text"): string {
    const value = raw[key];

    if (typeof value !== "string" || value.length > max || (pattern && !pattern.test(value))) {
      this.fail(`${path}.${key}`, pattern ? `must be a valid ${label}` : `must be a string of at most ${max} characters`);
      return "";
    }

    return value;
  }

  color(path: string, raw: Raw, key: string): string {
    return this.string(path, raw, key, 9, COLOR_PATTERN, "color like #RRGGBB or #RRGGBBAA");
  }

  asset(path: string, raw: Raw, key: string): string {
    return this.string(path, raw, key, 68, ASSET_PATTERN, "media file name (letters, digits, . _ -; png, jpg, webp or gif)");
  }

  variable(path: string, raw: Raw, key: string, expected: VariableType): string {
    const name = this.string(path, raw, key, 80);
    const variable = variableOf(name);

    if (!variable) {
      this.fail(`${path}.${key}`, `unknown variable "${name}"`);
    } else if (variable.type !== expected) {
      this.fail(`${path}.${key}`, `variable "${name}" is ${variable.type}, expected ${expected}`);
    }

    return name;
  }
}

const COMMON_KEYS = ["id", "name", "type", "x", "y", "w", "h", "rotation", "visible", "locked"] as const;
const PROGRESS_EXTRAS = ["trackRadius", "borderWidth", "borderColor", "gradient"] as const;
const COORDINATE = LIMITS.maxCoordinate;

function parseGradient(check: Checker, path: string, value: unknown): Gradient | null {
  if (value === null) {
    return null;
  }

  if (!isRecord(value)) {
    check.fail(path, "must be null or an object");
    return null;
  }

  check.keys(path, value, ["to", "direction"]);
  const direction = value.direction;

  if (direction !== "horizontal" && direction !== "vertical") {
    check.fail(`${path}.direction`, 'must be "horizontal" or "vertical"');
  }

  return { to: check.color(path, value, "to"), direction: direction === "vertical" ? "vertical" : "horizontal" };
}

function parseSource(check: Checker, path: string, value: unknown): ImageSource {
  const fallback: ImageSource = { kind: "asset", asset: "" };

  if (!isRecord(value)) {
    check.fail(path, "must be an object");
    return fallback;
  }

  if (value.kind === "asset") {
    check.keys(path, value, ["kind", "asset"]);
    return { kind: "asset", asset: check.asset(path, value, "asset") };
  }

  if (value.kind === "variable") {
    check.keys(path, value, ["kind", "name"]);
    return { kind: "variable", name: check.variable(path, value, "name", "image") };
  }

  check.fail(`${path}.kind`, 'must be "asset" or "variable"');
  return fallback;
}

function parseProgressValue(check: Checker, path: string, value: unknown): ProgressValue {
  const fallback: ProgressValue = { kind: "fixed", value: 0 };

  if (!isRecord(value)) {
    check.fail(path, "must be an object");
    return fallback;
  }

  if (value.kind === "fixed") {
    check.keys(path, value, ["kind", "value"]);
    return { kind: "fixed", value: check.number(path, value, "value", 0, 1) };
  }

  if (value.kind === "variable") {
    check.keys(path, value, ["kind", "name"]);
    return { kind: "variable", name: check.variable(path, value, "name", "ratio") };
  }

  check.fail(`${path}.kind`, 'must be "fixed" or "variable"');
  return fallback;
}

/** Shared across the whole tree: ids must be unique design-wide and the layer cap counts groups and children together. */
type Walk = { readonly ids: Set<string>; count: number };

function parseLayers(check: Checker, path: string, raw: readonly unknown[], depth: number, walk: Walk): Layer[] {
  const layers: Layer[] = [];

  raw.forEach((item: unknown, index) => {
    if (walk.count >= LIMITS.maxLayers) {
      if (walk.count === LIMITS.maxLayers) {
        check.fail(path, `at most ${LIMITS.maxLayers} layers, groups and their children included`);
        walk.count += 1;
      }

      return;
    }

    walk.count += 1;
    const layer = parseLayer(check, `${path}[${index}]`, item, depth, walk);

    if (layer) {
      if (walk.ids.has(layer.id)) {
        check.fail(`${path}[${index}].id`, `duplicate id "${layer.id}"`);
      }

      walk.ids.add(layer.id);
      layers.push(layer);
    }
  });

  return layers;
}

function parseLayer(check: Checker, path: string, raw: unknown, depth: number, walk: Walk): Layer | null {
  if (!isRecord(raw)) {
    check.fail(path, "must be an object");
    return null;
  }

  const common = {
    id: check.string(path, raw, "id", 40, ID_PATTERN, "id (letters, digits, _ -)"),
    name: check.string(path, raw, "name", LIMITS.maxLayerName),
    x: check.number(path, raw, "x", -COORDINATE, COORDINATE),
    y: check.number(path, raw, "y", -COORDINATE, COORDINATE),
    w: check.number(path, raw, "w", 1, COORDINATE),
    h: check.number(path, raw, "h", 1, COORDINATE),
    rotation: check.number(path, raw, "rotation", -360, 360),
    visible: check.boolean(path, raw, "visible"),
    locked: check.boolean(path, raw, "locked"),
  };
  const radius = (): number => check.number(path, raw, "radius", 0, COORDINATE);

  switch (raw.type) {
    case "rect": {
      check.keys(path, raw, [...COMMON_KEYS, "color", "radius", "gradient"]);
      return {
        ...common,
        type: "rect",
        color: check.color(path, raw, "color"),
        radius: radius(),
        gradient: parseGradient(check, `${path}.gradient`, raw.gradient),
      };
    }
    case "text": {
      check.keys(path, raw, [...COMMON_KEYS, "text", "size", "color", "align", "font", "weight", "italic", "letterSpacing"]);
      const text = check.string(path, raw, "text", LIMITS.maxTextLength);
      const align = raw.align;

      if (align !== "left" && align !== "center" && align !== "right") {
        check.fail(`${path}.align`, 'must be "left", "center" or "right"');
      }

      for (const name of placeholdersOf(text)) {
        const type = variableOf(name)?.type;

        if (!type) {
          check.fail(`${path}.text`, `unknown variable "{{${name}}}"`);
        } else if (type === "image") {
          check.fail(`${path}.text`, `image variable "${name}" cannot be inserted in a text`);
        }
      }

      const font = raw.font === undefined ? undefined : check.string(path, raw, "font", 60, FONT_NAME_PATTERN, "Google Fonts family name");
      const weight = raw.weight === undefined ? undefined : check.number(path, raw, "weight", 100, 900, true);
      const italic = raw.italic === undefined ? undefined : check.boolean(path, raw, "italic");
      const letterSpacing = raw.letterSpacing === undefined ? undefined : check.number(path, raw, "letterSpacing", -100, 200);

      if (weight !== undefined && !(FONT_WEIGHTS as readonly number[]).includes(weight)) {
        check.fail(`${path}.weight`, "must be 100, 200, 300, 400, 500, 600, 700, 800 or 900");
      }

      return {
        ...common,
        type: "text",
        text,
        size: check.number(path, raw, "size", 1, LIMITS.maxFontSize),
        color: check.color(path, raw, "color"),
        align: align === "center" || align === "right" ? align : "left",
        ...(font ? { font } : {}),
        ...(weight !== undefined ? { weight } : {}),
        ...(italic !== undefined ? { italic } : {}),
        ...(letterSpacing ? { letterSpacing } : {}),
      };
    }
    case "image": {
      check.keys(path, raw, [...COMMON_KEYS, "source", "radius"]);
      return { ...common, type: "image", source: parseSource(check, `${path}.source`, raw.source), radius: radius() };
    }
    case "gif": {
      check.keys(path, raw, [...COMMON_KEYS, "asset", "radius"]);
      const asset = check.asset(path, raw, "asset");

      if (asset && !isGifAsset(asset)) {
        check.fail(`${path}.asset`, "a GIF layer needs a .gif file");
      }

      return { ...common, type: "gif", asset, radius: radius() };
    }
    case "progress": {
      check.keys(path, raw, [...COMMON_KEYS, "value", "color", "track", "radius", ...PROGRESS_EXTRAS]);
      const fill = radius();

      // Files written before these options existed stay valid: a missing option takes its plain default.
      return {
        ...common,
        type: "progress",
        value: parseProgressValue(check, `${path}.value`, raw.value),
        color: check.color(path, raw, "color"),
        track: check.color(path, raw, "track"),
        radius: fill,
        trackRadius: raw.trackRadius === undefined ? fill : check.number(path, raw, "trackRadius", 0, COORDINATE),
        borderWidth: raw.borderWidth === undefined ? 0 : check.number(path, raw, "borderWidth", 0, LIMITS.maxBorderWidth),
        borderColor: raw.borderColor === undefined ? "#ffffff" : check.color(path, raw, "borderColor"),
        gradient: raw.gradient === undefined ? null : parseGradient(check, `${path}.gradient`, raw.gradient),
      };
    }
    case "group": {
      check.keys(path, raw, [...COMMON_KEYS, "children"]);

      if (depth >= LIMITS.maxGroupDepth) {
        check.fail(path, `groups can be nested ${LIMITS.maxGroupDepth} levels deep at most`);

        return null;
      }

      if (!Array.isArray(raw.children)) {
        check.fail(`${path}.children`, "must be a list");

        return { ...common, type: "group", children: [] };
      }

      return { ...common, type: "group", children: parseLayers(check, `${path}.children`, raw.children, depth + 1, walk) };
    }
    default:
      check.fail(`${path}.type`, 'must be "rect", "text", "image", "gif", "progress" or "group"');
      return null;
  }
}

function parseBackground(check: Checker, value: unknown): Background {
  const fallback: Background = { kind: "color", color: "#000000" };

  if (!isRecord(value)) {
    check.fail("background", "must be an object");
    return fallback;
  }

  if (value.kind === "color") {
    check.keys("background", value, ["kind", "color"]);
    return { kind: "color", color: check.color("background", value, "color") };
  }

  if (value.kind === "asset") {
    check.keys("background", value, ["kind", "asset"]);
    return { kind: "asset", asset: check.asset("background", value, "asset") };
  }

  check.fail("background.kind", 'must be "color" or "asset"');
  return fallback;
}

/** Strictly validates untrusted JSON (a file, an upload) and returns a design, or every problem found. */
export function parseDesign(raw: unknown): ParseResult {
  const check = new Checker();

  if (!isRecord(raw)) {
    return { ok: false, errors: ["design: must be an object"] };
  }

  check.keys("design", raw, ["version", "name", "width", "height", "background", "layers"]);

  if (raw.version !== DESIGN_VERSION) {
    check.fail("version", `must be ${DESIGN_VERSION}`);
  }

  const name = check.string("design", raw, "name", 48, NAME_PATTERN, "name (lowercase letters, digits and dashes)");
  const width = check.number("design", raw, "width", LIMITS.minSide, LIMITS.maxSide, true);
  const height = check.number("design", raw, "height", LIMITS.minSide, LIMITS.maxSide, true);
  const background = parseBackground(check, raw.background);
  let layers: Layer[] = [];

  if (!Array.isArray(raw.layers)) {
    check.fail("layers", "must be a list");
  } else {
    layers = parseLayers(check, "layers", raw.layers, 0, { ids: new Set(), count: 0 });
  }

  return check.errors.length > 0
    ? { ok: false, errors: check.errors }
    : { ok: true, design: { version: DESIGN_VERSION, name, width, height, background, layers } };
}

/** Problems that do not make a design invalid but will make rendering it fail or look wrong. */
export function designWarnings(design: EmbedDesign): readonly string[] {
  const warnings: string[] = [];
  if (isAnimated(design) && (design.width > LIMITS.gifMaxSide || design.height > LIMITS.gifMaxSide)) {
    warnings.push(`Animated designs are limited to ${LIMITS.gifMaxSide} px per side; this one is ${design.width}×${design.height}.`);
  }

  return warnings;
}
