import type { EmbedDesign } from "./design.ts";
import { placeholdersOf } from "./variables.ts";

/** Variable names a design reads (texts, image sources, progress values), so resolvers load only what is shown. */
export function variablesUsed(design: EmbedDesign): ReadonlySet<string> {
  const used = new Set<string>();

  for (const layer of design.layers) {
    if (!layer.visible) {
      continue;
    }

    if (layer.type === "text") {
      placeholdersOf(layer.text).forEach((name) => used.add(name));
    } else if (layer.type === "image" && layer.source.kind === "variable") {
      used.add(layer.source.name);
    } else if (layer.type === "progress" && layer.value.kind === "variable") {
      used.add(layer.value.name);
    }
  }

  return used;
}
