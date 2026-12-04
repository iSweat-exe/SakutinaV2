import type { Client } from "discord.js";

import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { Anniversary } from "@/domain/social/anniversary.ts";
import { partnerOf } from "@/domain/social/social-types.ts";
import { logger } from "@/shared/logger.ts";

/** Souhaite l'anniversaire aux deux époux, chacun en message privé. Au mieux : des messages privés fermés ne bloquent rien. */
export type AnniversaryNotifier = (anniversary: Anniversary) => Promise<void>;

export function createAnniversaryNotifier(client: Client): AnniversaryNotifier {
  const text = messages.social.marry.anniversary;

  return async ({ marriage, years }) => {
    const panel = createPanel({
      category: "social",
      title: text.title,
      description: text.text(`<@${marriage.memberA}>`, `<@${marriage.memberB}>`, years),
      footer: text.footer,
    });

    for (const memberId of [marriage.memberA, partnerOf(marriage, marriage.memberA)]) {
      try {
        await post(await (await client.users.fetch(memberId)).createDM(), panel);
      } catch (error) {
        // Messages privés fermés, compte supprimé : rien à faire.
        logger.info("Could not send an anniversary message", { error: error instanceof Error ? error.message : String(error) });
      }
    }
  };
}
