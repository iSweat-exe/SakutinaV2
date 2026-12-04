import {
  buildDeclinedPanel,
  buildExpiredPanel,
  buildMarriedPanel,
} from "@/discord/commands/marry/marry-panels.ts";
import { refusalPanel } from "@/discord/commands/social-refusals.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { socialScopeOf } from "@/discord/guild.ts";
import { acknowledge, respond, update } from "@/discord/ui/replies.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { PROPOSAL_MS } from "@/domain/social/social-types.ts";

/**
 * Les boutons d'une demande en mariage. La personne demandée est le « propriétaire » du bouton : le routeur a déjà vérifié
 * que c'est elle qui clique. L'identifiant porte aussi l'auteur de la demande et l'heure d'envoi : la demande expire sans
 * rien garder en mémoire.
 */
export const marryComponents: ComponentHandler = {
  namespace: "mr",
  directMessages: true,
  async handle(interaction, { socialService }, id) {
    if (!interaction.isButton() || (id.action !== "accept" && id.action !== "decline")) {
      return;
    }

    const [proposerId, issued] = id.args;
    const issuedAt = Number(issued);

    if (!proposerId || !Number.isFinite(issuedAt)) {
      return;
    }

    if (Date.now() - issuedAt * 1_000 > PROPOSAL_MS) {
      await update(interaction, buildExpiredPanel());
      return;
    }

    const targetId = interaction.user.id;

    if (id.action === "decline") {
      await update(interaction, buildDeclinedPanel(targetId));
      return;
    }

    const scope = socialScopeOf(interaction);

    // L'écriture et le GIF peuvent dépasser 3 s ; chaque issue remplace de toute façon le message (les boutons disparaissent).
    await acknowledge(interaction);

    try {
      await socialService.marry(scope, proposerId, targetId);
    } catch (error) {
      if (error instanceof SocialError) {
        // Le store parle du « premier » (l'auteur de la demande) et du « second » (celui qui clique) : ici, les rôles s'inversent.
        const refusal =
          error.code === "already_married"
            ? new SocialError("target_married")
            : error.code === "target_married"
              ? new SocialError("already_married")
              : error;

        await respond(interaction, refusalPanel(refusal, `<@${proposerId}>`));
        return;
      }

      throw error;
    }

    await respond(interaction, buildMarriedPanel(proposerId, targetId, await socialService.gifFor(scope, "kiss")), {
      mentions: [proposerId],
    });
  },
};
