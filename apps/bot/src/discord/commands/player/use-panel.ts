import { encodeId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { itemLabel, roleMention, untilText } from "@/discord/commands/shop/shared.ts";
import { replayedPanel } from "@/discord/commands/economy/shared.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { successPanel, type Panel } from "@/discord/ui/panels.ts";
import type { UseResult } from "@/domain/shop/shop-service.ts";

/** Ce qu'un objet utilisé a fait, avec un bouton pour revenir à l'inventaire. */
export function usePanel(result: UseResult, currency: string, ownerId: string): Panel {
  if (result.replayed) {
    return replayedPanel();
  }

  const text = messages.player.use;
  const name = itemLabel(result.item);
  const latest = result.effects.reduce<Date | null>(
    (last, effect) => (last === null || effect.expiresAt > last ? effect.expiresAt : last),
    null,
  );
  const description = (() => {
    switch (result.effect.type) {
      case "money":
        return text.money(name, formatCoins(result.money, currency), formatCoins(result.walletAfter, currency));
      case "work_reset":
        return text.workReset(name);
      case "tax_shield":
        return text.taxShield(name, latest ? untilText(latest) : "?");
      case "boost":
        return text.boost(name, latest ? untilText(latest) : "?");
      case "role":
        return text.role(name, roleMention(result.effect.roleId), result.roleExpiresAt ? untilText(result.roleExpiresAt) : null);
      case "none":
        return name;
    }
  })();

  return successPanel({
    category: "economy",
    title: text.title,
    description,
    rows: [buttonRow(button({ id: encodeId("iv", "back", ownerId), label: text.back }))],
  });
}
