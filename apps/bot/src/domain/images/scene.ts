import type { SceneInput, SceneLayer } from "@sakutina/native";

/** A value in a template: a literal, or a `{{name}}` placeholder resolved when the image is rendered. */
type Text = string;

type Common = Readonly<{ x: number; y: number }>;
type Box = Common & Readonly<{ w: number; h: number; radius?: number }>;

export type RectOptions = Box & Readonly<{ color: Text }>;
export type TextOptions = Common &
  Readonly<{ text: Text; size: number; color: Text; align?: "left" | "center" | "right"; maxWidth?: number }>;
export type ImageOptions = Box & Readonly<{ source: string }>;

/** Dynamic inputs of a render: texts/colors by name, and encoded images by name. */
export type SceneVariables = Readonly<{
  text?: Readonly<Record<string, string | number>>;
  images?: Readonly<Record<string, Uint8Array | undefined>>;
}>;

type Element =
  | Readonly<{ kind: "rect"; options: RectOptions }>
  | Readonly<{ kind: "text"; options: TextOptions }>
  | Readonly<{ kind: "image"; options: ImageOptions }>;

const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

/** Replaces `{{name}}` with the variable's value; an unknown name becomes an empty string. */
export function fill(template: string, values: SceneVariables["text"]): string {
  return template.replace(PLACEHOLDER, (_, name: string) => String(values?.[name] ?? ""));
}

/**
 * An image template: build it once (`scene(...).rect(...).text(...).image(...)`), then call `compose(variables)` for each
 * image. Placeholders (`{{name}}`) go in text and color values; an image layer names the variable holding its bytes and is
 * skipped when that variable is absent. Pure: the bytes are drawn by the native addon (`app/scene-renderer.ts`).
 */
export class SceneTemplate {
  private constructor(
    readonly width: number,
    readonly height: number,
    readonly background: Text,
    private readonly elements: readonly Element[],
  ) {}

  static create(width: number, height: number, background: Text = "#14161a"): SceneTemplate {
    return new SceneTemplate(width, height, background, []);
  }

  rect(options: RectOptions): SceneTemplate {
    return this.add({ kind: "rect", options });
  }

  text(options: TextOptions): SceneTemplate {
    return this.add({ kind: "text", options });
  }

  image(options: ImageOptions): SceneTemplate {
    return this.add({ kind: "image", options });
  }

  /** Resolves every placeholder and returns what the renderer draws. */
  compose(variables: SceneVariables = {}): SceneInput {
    const layers: SceneLayer[] = [];

    for (const element of this.elements) {
      if (element.kind === "rect") {
        const { x, y, w, h, radius, color } = element.options;
        layers.push({ kind: "rect", x, y, w, h, radius, color: fill(color, variables.text) });
      } else if (element.kind === "text") {
        const { x, y, size, align, maxWidth, text, color } = element.options;
        layers.push({ kind: "text", x, y, size, align, maxWidth, text: fill(text, variables.text), color: fill(color, variables.text) });
      } else {
        const { x, y, w, h, radius, source } = element.options;
        const data = variables.images?.[source];

        if (data) {
          layers.push({ kind: "image", x, y, w, h, radius, data });
        }
      }
    }

    return { width: this.width, height: this.height, background: fill(this.background, variables.text), layers };
  }

  private add(element: Element): SceneTemplate {
    return new SceneTemplate(this.width, this.height, this.background, [...this.elements, element]);
  }
}

/** Shorthand for `SceneTemplate.create`. */
export const scene = SceneTemplate.create;
