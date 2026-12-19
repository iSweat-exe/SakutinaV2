import { fontsOf, variablesUsed } from "@sakutina/embed-design";
import { AttachmentBuilder, type GuildMember } from "discord.js";

import { resolveValues, type EmbedServices } from "@/discord/embeds/resolvers.ts";
import { subjectOf } from "@/discord/embeds/subject.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { drawEmbed, type RenderedEmbed } from "@/domain/images/embed-library.ts";

export type EmbedAttachment = Readonly<{
  /** Add to `files` of the reply. */
  file: AttachmentBuilder;
  /** For `attachment://` in an image of the message. */
  url: string;
  rendered: RenderedEmbed;
}>;

/**
 * The one-line way to put a designed image in a message: `const { file, url } = await renderEmbed(context, "profile-card", { member })`.
 * Designs are made in the panel (/dev/embeds) and live in `apps/bot/assets/embeds/`; values come from the bot's services and
 * only for the variables the design reads. Returns `null` when the native addon is not compiled.
 * Throws `EmbedDesignError` when the design is missing or invalid.
 */
export async function renderEmbed(
  context: Pick<HandlerContext, "embedLibrary" | "sceneRenderer" | "fontLoader"> & EmbedServices,
  name: string,
  subject: Readonly<{ member: GuildMember }>,
): Promise<EmbedAttachment | null> {
  if (!context.sceneRenderer) {
    return null;
  }

  const loaded = await context.embedLibrary.load(name);
  // Only the fonts the design's visible texts use are fetched, in parallel with the values.
  const [values, fonts] = await Promise.all([
    resolveValues(subjectOf(subject.member), context, variablesUsed(loaded.design)),
    context.fontLoader.load(fontsOf(loaded.design)),
  ]);
  const rendered = await drawEmbed(context.sceneRenderer, loaded, values, fonts);

  return {
    file: new AttachmentBuilder(Buffer.from(rendered.bytes), { name: rendered.fileName }),
    url: `attachment://${rendered.fileName}`,
    rendered,
  };
}
