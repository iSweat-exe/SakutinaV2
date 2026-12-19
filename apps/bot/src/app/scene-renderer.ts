import { loadNativeAddon } from "@sakutina/native";

import type { SceneRenderer } from "@/domain/images/scene-renderer.ts";
import { logger } from "@/shared/logger.ts";

/** Plugs the Rust addon into `SceneRenderer`; `null` when the addon is not compiled (image features are then off). */
export function createSceneRenderer(): SceneRenderer | null {
  const native = loadNativeAddon();

  if (!native.ok) {
    logger.warn("Native addon unavailable: custom images are disabled", { reason: native.reason });
    return null;
  }

  return { render: (input) => native.addon.renderScene(input) };
}
