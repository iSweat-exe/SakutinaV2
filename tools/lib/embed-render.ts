import { exampleValues, fontsOf, parseDesign, type DesignValues } from "../../packages/embed-design/src/index.ts";
import { createFontLoader } from "../../apps/bot/src/app/font-loader.ts";
import { EMBEDS_DIRECTORY, readMedia } from "../../apps/bot/src/app/embed-library.ts";
import { drawEmbed, type RenderedEmbed } from "../../apps/bot/src/domain/images/embed-library.ts";
import { loadNativeAddon } from "../../packages/native/index.ts";

/** One loader for the process: fonts are downloaded once and cached on disk like in the bot. */
const fontLoader = createFontLoader();

export type RenderOutcome = Readonly<{ ok: true; rendered: RenderedEmbed }> | Readonly<{ ok: false; errors: readonly string[] }>;

/** Example values of the whole catalogue, with the given texts and ratios on top (what the editor lets you change). */
export function valuesWith(
  overrides: Readonly<{
    text?: Readonly<Record<string, string>>;
    ratios?: Readonly<Record<string, number>>;
    images?: Readonly<Record<string, Uint8Array>>;
  }> = {},
): DesignValues {
  const base = exampleValues();

  return {
    ...base,
    text: { ...base.text, ...overrides.text },
    ratios: { ...base.ratios, ...overrides.ratios },
    images: { ...base.images, ...overrides.images },
  };
}

/** Draws raw design JSON with the real native engine and the repository's media; shared by the editor's engine server and `bun run embed`. */
export async function renderDesign(raw: unknown, values: DesignValues, directory = EMBEDS_DIRECTORY): Promise<RenderOutcome> {
  const parsed = parseDesign(raw);

  if (!parsed.ok) {
    return { ok: false, errors: parsed.errors };
  }

  const native = loadNativeAddon();

  if (!native.ok) {
    return { ok: false, errors: [`The native addon is not built (bun run native:build): ${native.reason}`] };
  }

  try {
    const [media, fonts] = await Promise.all([readMedia(directory, parsed.design), fontLoader.load(fontsOf(parsed.design))]);

    return {
      ok: true,
      rendered: await drawEmbed({ render: (scene) => native.addon.renderScene(scene) }, { design: parsed.design, media }, values, fonts),
    };
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : String(error)] };
  }
}
