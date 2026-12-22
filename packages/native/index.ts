import { createRequire } from "node:module";

/** One layer of a scene; see `src/bindings/scene.rs` for which fields each `kind` uses. */
export type SceneLayer = Readonly<{
  kind: "rect" | "text" | "image" | "gif";
  x: number;
  y: number;
  w?: number;
  h?: number;
  radius?: number;
  /** `#RRGGBB` or `#RRGGBBAA`. */
  color?: string;
  text?: string;
  size?: number;
  align?: "left" | "center" | "right";
  maxWidth?: number;
  /** Extra pixels between characters, negative to tighten (text). */
  letterSpacing?: number;
  data?: Uint8Array;
  /** Degrees, clockwise, around the layer's center. */
  rotation?: number;
  /** Gradient end color (rect); `color` is the start. */
  color2?: string;
  gradient?: "horizontal" | "vertical";
  /** Encoded TTF/OTF bytes for a text layer (at most 2 MB); the bundled Geist is drawn when absent or unreadable. */
  font?: Uint8Array;
}>;

export type SceneInput = Readonly<{
  width: number;
  height: number;
  background: string;
  layers: readonly SceneLayer[];
}>;

/** A compiled filter pattern (Rust `regex`: linear time, no backreference nor look-around). */
export interface NativePattern {
  test(text: string): boolean;
}

/** Fonctions exposées par `src/lib.rs`. */
export interface NativeAddon {
  /** Draws a generic scene off the main thread: a PNG, or an animated GIF when a layer has kind `gif`. */
  renderScene(input: SceneInput): Promise<Uint8Array>;
  /** Case-insensitive; `compile` throws when the pattern is invalid or too large. */
  Pattern: Readonly<{ compile(pattern: string): NativePattern }>;
}

export type NativeLoadResult =
  | Readonly<{ ok: true; addon: NativeAddon }>
  | Readonly<{ ok: false; reason: string }>;

/**
 * Charge l'addon compilé (`bun run native:build`). Ne lève jamais : un bot sans
 * addon (non compilé, plateforme non supportée) continue de fonctionner sans
 * les fonctions qui en dépendent.
 */
export function loadNativeAddon(): NativeLoadResult {
  try {
    const require = createRequire(import.meta.url);
    const addon = require("./dist/sakutina_native.node") as NativeAddon;

    return { ok: true, addon };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
