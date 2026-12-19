import { messages } from "@/discord/messages.ts";
import { errorPanel, type Panel } from "@/discord/ui/panels.ts";
import { EngagementError } from "@/domain/engagement/engagement-error.ts";

const text = messages.engagement;

/** Le refus d'une règle d'engagement, en message privé. `roleMention` complète « réservé aux membres… ». */
export function refusalPanel(error: EngagementError, roleMention = "le rôle exigé"): Panel {
  const describe = (title: string, description: string): Panel => errorPanel({ category: "community", title, description });

  switch (error.code) {
    case "invalid_birthday":
      return describe(text.birthday.errorTitle, text.birthday.invalid);
    case "sticky_limit":
      return describe(text.sticky.errorTitle, text.sticky.limit(error.detail ?? 0));
    case "sticky_missing":
      return describe(text.sticky.errorTitle, text.sticky.empty);
    case "invalid_emoji":
      return describe(text.starboard.errorTitle, text.starboard.invalidEmoji);
    case "invalid_threshold":
      return describe(text.starboard.errorTitle, text.starboard.invalidThreshold);
    case "giveaway_limit":
      return describe(text.giveaway.errorTitle, text.giveaway.limit(error.detail ?? 0));
    case "giveaway_duration":
      return describe(text.giveaway.errorTitle, text.giveaway.duration);
    case "giveaway_winners":
      return describe(text.giveaway.errorTitle, text.giveaway.winners(error.detail ?? 0));
    case "giveaway_prize":
      return describe(text.giveaway.errorTitle, text.giveaway.prize);
    case "giveaway_coins_cap":
      return describe(text.giveaway.errorTitle, text.giveaway.coinsCap(error.detail ?? 0));
    case "giveaway_not_found":
      return describe(text.giveaway.errorTitle, text.giveaway.notFound);
    case "giveaway_closed":
      return describe(text.giveaway.errorTitle, text.giveaway.closed);
    case "giveaway_still_open":
      return describe(text.giveaway.errorTitle, text.giveaway.stillOpen);
    case "giveaway_coins_reroll":
      return describe(text.giveaway.errorTitle, text.giveaway.coinsReroll);
    case "no_entrants":
      return describe(text.giveaway.errorTitle, text.giveaway.noEntrants);
    case "role_required":
      return describe(text.giveaway.errorTitle, text.giveaway.roleRequired(roleMention));
  }
}

/** Exécute `action` ; une `EngagementError` devient un panneau privé, tout le reste remonte. */
export async function refusalOf<T>(
  action: () => Promise<T>,
  roleMention?: string,
): Promise<{ ok: true; value: T } | { ok: false; panel: Panel }> {
  try {
    return { ok: true, value: await action() };
  } catch (error) {
    if (error instanceof EngagementError) {
      return { ok: false, panel: refusalPanel(error, roleMention) };
    }

    throw error;
  }
}
