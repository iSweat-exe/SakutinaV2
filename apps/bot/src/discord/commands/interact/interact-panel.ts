import { encodeId } from "@/discord/components/custom-id.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import type { Gif, SocialAction } from "@/domain/social/social-types.ts";

export type InteractionView = Readonly<{
  action: SocialAction;
  actorId: string;
  /** Sans cible : pas de compteur, pas de bouton. */
  targetId: string | null;
  gif: Gif;
  count: number | null;
  /** Message privé : le compteur est celui de la conversation, pas d'un serveur. */
  direct?: boolean;
  /** `true` pour la réponse de la cible : le texte « rendu » et aucun bouton. */
  back?: boolean;
  /** Secondes depuis 1970 : le bouton « rendre » expire avec ce délai (voir `INTERACTION_REPLY_MS`). */
  issuedAt: number;
}>;

/** Le message d'une interaction : texte, compteur de la cible, GIF et, avec une cible, le bouton pour rendre. */
export function buildInteractionPanel(view: InteractionView): Panel {
  const text = messages.social.actions[view.action];
  const user = `<@${view.actorId}>`;
  const target = view.targetId ? `<@${view.targetId}>` : null;
  const lines = [target ? (view.back ? text.back(user, target) : text.to(user, target)) : text.alone(user)];

  if (target && view.count !== null) {
    lines.push(messages.social.interact.received(target, view.count, view.direct === true));
  }

  if (view.gif.animeName) {
    lines.push(messages.social.interact.anime(view.gif.animeName));
  }

  return createPanel({
    category: "social",
    description: lines.join("\n"),
    images: [{ url: view.gif.url, description: text.description }],
    rows:
      view.targetId && !view.back
        ? [
            buttonRow(
              // Le « propriétaire » du bouton est la cible : c'est elle seule qui peut répondre (voir le routeur).
              button({ id: encodeId("ia", "back", view.targetId, view.actorId, view.action, view.issuedAt), label: text.button }),
            ),
          ]
        : [],
  });
}
