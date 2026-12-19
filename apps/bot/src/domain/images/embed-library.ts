import { composeDesign, type DesignValues, type EmbedDesign, type FontFiles, type MediaFiles } from "@sakutina/embed-design";

import type { SceneRenderer } from "@/domain/images/scene-renderer.ts";

/** A design with the media files it references, read and validated. */
export type LoadedEmbed = Readonly<{ design: EmbedDesign; media: MediaFiles }>;

/** Source of embed designs (the repository's `assets/embeds/` folder in production). */
export interface EmbedLibrary {
  /** Throws `EmbedDesignError` when the design is missing or invalid. */
  load(name: string): Promise<LoadedEmbed>;
}

export class EmbedDesignError extends Error {
  constructor(
    readonly design: string,
    readonly problems: readonly string[],
  ) {
    super(`Embed design "${design}": ${problems.join("; ")}`);
  }
}

export type RenderedEmbed = Readonly<{
  bytes: Uint8Array;
  format: "png" | "gif";
  /** Ready for `AttachmentBuilder`, and for `attachment://` in a message. */
  fileName: string;
  /** Media that could not be found; the image was still rendered without them. */
  warnings: readonly string[];
}>;

/** Composes a design with resolved values and draws it: a PNG, or an animated GIF when it holds a GIF layer. */
export async function drawEmbed(
  renderer: SceneRenderer,
  loaded: LoadedEmbed,
  values: DesignValues,
  fonts: FontFiles = {},
): Promise<RenderedEmbed> {
  const { scene, format, warnings } = composeDesign(loaded.design, values, loaded.media, fonts);

  return { bytes: await renderer.render(scene), format, fileName: `${loaded.design.name}.${format}`, warnings };
}
