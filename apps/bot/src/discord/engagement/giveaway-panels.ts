import { discordTime } from "@/discord/formatting.ts";
import { encodeId } from "@/discord/components/custom-id.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import type { Giveaway } from "@/domain/engagement/engagement-types.ts";

const text = messages.engagement.giveaway;

/** Espace de noms des boutons d'un giveaway ; le propriétaire de l'identifiant est sans objet (ouvert à tous). */
export const GIVEAWAY_NAMESPACE = "gv";

export function giveawayPanel(giveaway: Giveaway): Panel {
  return createPanel({
    category: "community",
    title: text.postTitle,
    description: text.postBody(
      giveaway.prize,
      `<@${giveaway.hostId}>`,
      giveaway.winners,
      discordTime(giveaway.endsAt, "R"),
      giveaway.coins > 0 ? giveaway.coins : null,
      giveaway.requiredRoleId ? `<@&${giveaway.requiredRoleId}>` : null,
    ),
    footer: text.footer,
    rows: [buttonRow(button({ id: encodeId(GIVEAWAY_NAMESPACE, "join", "x", giveaway.id), label: text.enter, intent: "success" }))],
  });
}

export function giveawayEndedPanel(giveaway: Giveaway, paid: ReadonlyMap<string, number>): Panel {
  return createPanel({
    category: "community",
    tone: "info",
    title: text.endedTitle,
    description: text.endedBody(giveaway.prize, giveaway.winnerIds, paid),
    footer: text.footer,
  });
}

export function giveawayCancelledPanel(giveaway: Giveaway): Panel {
  return createPanel({
    category: "community",
    tone: "warning",
    title: text.cancelledTitle,
    description: text.cancelledBody(giveaway.prize),
    footer: text.footer,
  });
}
