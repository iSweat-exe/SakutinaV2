import { encodeId } from "@/discord/components/custom-id.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, infoPanel, successPanel, warningPanel, type Panel } from "@/discord/ui/panels.ts";
import type { Gif } from "@/domain/social/social-types.ts";

/** La demande : deux boutons, que seule la personne demandée peut utiliser (elle en est le « propriétaire » pour le routeur). */
export function buildProposalPanel(proposerId: string, targetId: string, gif: Gif, issuedAt: number): Panel {
  const text = messages.social.marry.propose;

  return createPanel({
    category: "social",
    title: text.title,
    description: text.text(`<@${proposerId}>`, `<@${targetId}>`),
    images: [{ url: gif.url, description: text.title }],
    footer: text.footer,
    rows: [
      buttonRow(
        button({ id: encodeId("mr", "accept", targetId, proposerId, issuedAt), label: text.accept, intent: "success" }),
        button({ id: encodeId("mr", "decline", targetId, proposerId, issuedAt), label: text.decline, intent: "danger" }),
      ),
    ],
  });
}

export function buildMarriedPanel(firstId: string, secondId: string, gif: Gif): Panel {
  const text = messages.social.marry.accepted;

  return successPanel({
    category: "social",
    title: text.title,
    description: `${text.text(`<@${firstId}>`, `<@${secondId}>`)}\n${text.bonus}`,
    images: [{ url: gif.url, description: text.title }],
  });
}

export function buildDeclinedPanel(targetId: string): Panel {
  const text = messages.social.marry.declined;

  return infoPanel({ category: "social", title: text.title, description: text.text(`<@${targetId}>`) });
}

export function buildExpiredPanel(): Panel {
  const text = messages.social.marry.expired;

  return warningPanel({ category: "social", title: text.title, description: text.text });
}
