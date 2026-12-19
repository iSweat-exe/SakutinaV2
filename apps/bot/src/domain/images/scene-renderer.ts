import type { SceneInput } from "@sakutina/native";

/** Draws a composed scene to PNG bytes. */
export interface SceneRenderer {
  render(input: SceneInput): Promise<Uint8Array>;
}
