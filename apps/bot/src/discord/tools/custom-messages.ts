import type { Message } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { resolveVariables } from "@/discord/tools/message-variables.ts";
import { renderVariables } from "@/domain/tools/message-variables.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { replyTo } from "@/discord/ui/replies.ts";

/** Répond à un message qui déclenche une réponse automatique du serveur. Le texte du message sert à comparer, puis disparaît. */
export async function answerCustomMessage(context: HandlerContext, message: Message<true>): Promise<void> {
  if (message.content === "") {
    return;
  }

  const found = await context.toolsService.matchCustomMessage(message.guildId, message.content);

  if (!found) {
    return;
  }

  await replyTo(
    message,
    createPanel({
      category: "community",
      description: renderVariables(found.response, await resolveVariables(context, message, found.response)),
    }),
  );
}
