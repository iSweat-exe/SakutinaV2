import { messages } from "@/discord/messages.ts";
import { errorPanel, type Panel } from "@/discord/ui/panels.ts";
import { MAX_BLOCKS } from "@/domain/social/social-types.ts";
import type { SocialError } from "@/domain/social/social-error.ts";

/** Le refus d'une interaction ou d'un mariage, en message privé : jamais d'erreur publique. */
export function refusalPanel(error: SocialError, other?: string): Panel {
  const { interact, marry, commands } = messages.social;

  switch (error.code) {
    case "module_disabled":
      return errorPanel({ category: "social", title: interact.disabledTitle, description: interact.moduleDisabled });
    case "action_disabled":
      return errorPanel({ category: "social", title: interact.actionDisabledTitle, description: interact.actionDisabled });
    case "marriage_disabled":
      return errorPanel({ category: "social", title: marry.closedTitle, description: marry.marriageDisabled });
    case "self":
      return errorPanel({ category: "social", title: interact.selfTitle, description: interact.self });
    case "already_married":
      return errorPanel({ category: "social", title: marry.alreadyMarriedTitle, description: marry.alreadyMarried });
    case "target_married":
      return errorPanel({
        category: "social",
        title: marry.alreadyMarriedTitle,
        description: marry.targetMarried(other ?? "Ce membre"),
      });
    case "not_married":
      return errorPanel({ category: "social", title: marry.divorce.notMarriedTitle, description: marry.divorce.notMarried });
    case "target_declined":
      return errorPanel({ category: "social", title: interact.declinedTitle, description: interact.declined });
    case "block_self":
      return errorPanel({ category: "social", title: commands.block.selfTitle, description: commands.block.self });
    case "block_limit":
      return errorPanel({ category: "social", title: commands.block.limitTitle, description: commands.block.limit(MAX_BLOCKS) });
  }
}
