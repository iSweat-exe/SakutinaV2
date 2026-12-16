import type { ComponentHandler } from "@/discord/components/handler.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { buildInventoryPanel } from "@/discord/professions/panels.ts";
import { handlerOf } from "@/discord/professions/handlers.ts";
import { professionName, replyOnProfessionError } from "@/discord/professions/shared.ts";
import { successPanel, warningPanel } from "@/discord/ui/panels.ts";
import { respondPrivately, update } from "@/discord/ui/replies.ts";
import { professionOf } from "@/domain/professions/catalog.ts";

const text = messages.job;

/** Les boutons communs des métiers : confirmer un accès, tout vendre, ouvrir le jeu d'un métier. */
export const jobComponents: ComponentHandler = {
  namespace: "jb",
  async handle(interaction, context, id) {
    if (!interaction.isButton()) {
      return;
    }

    const guildId = guildIdOf(interaction);
    const ownerId = id.ownerId;
    const { currencyName } = await context.guildService.settings(guildId);

    await replyOnProfessionError(interaction, currencyName, async () => {
      if (id.action === "cancel") {
        await update(interaction, warningPanel({ category: "economy", title: text.choose.title, description: text.choose.cancelled }));
      } else if (id.action === "unlock") {
        const profession = professionOf(id.args[0] ?? "");

        if (!profession) {
          return;
        }

        const run = await context.professionService.unlock(guildId, ownerId, profession.id, interaction.id);

        if (run.replayed) {
          return;
        }

        await update(
          interaction,
          successPanel({
            category: "economy",
            title: text.choose.title,
            description: `${text.choose.done(professionName(profession.id), formatCoins(run.result.price, currencyName), formatCoins(run.result.walletAfter, currencyName))}\n${text.choose.doneHint}`,
          }),
        );
      } else if (id.action === "play") {
        const handler = handlerOf(id.args[0] ?? "");

        if (handler) {
          await handler.play(interaction, context);
        }
      } else if (id.action === "sellAll") {
        const { total, walletAfter: wallet } = await context.professionService.sellAll(guildId, ownerId, interaction.id);

        if (total === 0) {
          await respondPrivately(
            interaction,
            warningPanel({ category: "economy", title: text.sell.title, description: text.sell.nothing }),
          );

          return;
        }

        await update(
          interaction,
          await buildInventoryPanel(
            context,
            guildId,
            ownerId,
            text.sell.sellAllDone(formatCoins(total, currencyName), formatCoins(wallet, currencyName)),
          ),
        );
      }
    });
  },
};
