import { buildInteractionPanel } from "@/discord/commands/interact/interact-panel.ts";
import { refusalPanel } from "@/discord/commands/social-refusals.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { socialScopeOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { acknowledge, respond, respondPrivately } from "@/discord/ui/replies.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { INTERACTION_REPLY_MS, isSocialAction } from "@/domain/social/social-types.ts";

/**
 * Le bouton « rendre » d'une interaction. Son identifiant porte la cible comme propriétaire (le routeur a donc déjà vérifié
 * que c'est elle qui clique), puis l'auteur, l'action et l'heure d'envoi : rien n'est gardé en mémoire, le bouton survit à un
 * redémarrage du bot et expire de lui-même.
 */
export const interactComponents: ComponentHandler = {
  namespace: "ia",
  directMessages: true,
  async handle(interaction, { socialService }, id) {
    if (!interaction.isButton() || id.action !== "back") {
      return;
    }

    const [actorId, action, issued] = id.args;
    const issuedAt = Number(issued);

    if (!actorId || !action || !isSocialAction(action) || !Number.isFinite(issuedAt)) {
      return;
    }

    if (Date.now() - issuedAt * 1_000 > INTERACTION_REPLY_MS) {
      const text = messages.social.interact;

      await respondPrivately(interaction, errorPanel({ category: "social", title: text.expiredTitle, description: text.expired }));
      return;
    }

    const scope = socialScopeOf(interaction);
    const targetId = interaction.user.id;

    try {
      await socialService.assertOpen(scope, action, targetId, actorId);
    } catch (error) {
      if (error instanceof SocialError) {
        await respondPrivately(interaction, refusalPanel(error));
        return;
      }

      throw error;
    }

    // Le GIF peut prendre plus de 3 s : on accuse réception, puis le message d'origine est remplacé (le bouton disparaît).
    await acknowledge(interaction);

    // Les rôles s'inversent : celui qui clique « fait » l'action, l'auteur d'origine la reçoit.
    const result = await socialService.interact(scope, targetId, actorId, action);

    await respond(
      interaction,
      buildInteractionPanel({
        action,
        actorId: targetId,
        targetId: actorId,
        gif: result.gif,
        count: result.count,
        direct: !interaction.guildId,
        back: true,
        issuedAt,
      }),
      { mentions: [actorId] },
    );
  },
};
