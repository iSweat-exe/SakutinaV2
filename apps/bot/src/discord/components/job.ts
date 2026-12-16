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
import { ProfessionError } from "@/domain/professions/profession-error.ts";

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
        const inventory = await context.professionService.inventory(guildId, ownerId);
        let total = 0;
        let wallet = 0;

        for (const stack of inventory.stacks.filter((entry) => entry.item.kind === "product")) {
          try {
            const run = await context.professionService.sell(guildId, ownerId, stack.item.id, "all", `${interaction.id}:${stack.item.id}`);

            if (!run.replayed) {
              total += run.result.quote.total;
              wallet = run.result.walletAfter;
            }
          } catch (error) {
            // Une ressource que la réserve ne peut pas payer n'empêche pas de vendre les autres.
            if (!(error instanceof ProfessionError)) {
              throw error;
            }
          }
        }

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
