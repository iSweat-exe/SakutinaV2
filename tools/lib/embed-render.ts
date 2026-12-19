import { exampleValues, parseDesign, type DesignValues } from "../../packages/embed-design/src/index.ts";
import { EMBEDS_DIRECTORY, readMedia } from "../../apps/bot/src/app/embed-library.ts";
import { drawEmbed, type RenderedEmbed } from "../../apps/bot/src/domain/images/embed-library.ts";
import { loadNativeAddon } from "../../packages/native/index.ts";

export type RenderOutcome = Readonly<{ ok: true; rendered: RenderedEmbed }> | Readonly<{ ok: false; errors: readonly string[] }>;

/** Example values of the whole catalogue, with the given texts and ratios on top (what the editor lets you change). */
export function valuesWith(
  overrides: Readonly<{ text?: Readonly<Record<string, string>>; ratios?: Readonly<Record<string, number>> }> = {},
): DesignValues {
  const base = exampleValues();

  return { ...base, text: { ...base.text, ...overrides.text }, ratios: { ...base.ratios, ...overrides.ratios } };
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
    const media = await readMedia(directory, parsed.design);

    return {
      ok: true,
      rendered: await drawEmbed({ render: (scene) => native.addon.renderScene(scene) }, { design: parsed.design, media }, values),
    };
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : String(error)] };
  }
}
