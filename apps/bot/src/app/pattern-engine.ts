import { loadNativeAddon } from "@sakutina/native";

import type { PatternEngine } from "@/domain/moderation/pattern-engine.ts";
import { logger } from "@/shared/logger.ts";

/** Plugs the Rust `regex` engine into the custom filters; `null` when the addon is not compiled (they are then skipped). */
export function createPatternEngine(): PatternEngine | null {
  const native = loadNativeAddon();

  if (!native.ok || !native.addon.Pattern) {
    logger.warn("Native addon unavailable: custom auto-moderation filters are skipped", {
      reason: native.ok ? "addon built without Pattern" : native.reason,
    });
    return null;
  }

  const { Pattern } = native.addon;

  return (pattern) => Pattern.compile(pattern);
}
