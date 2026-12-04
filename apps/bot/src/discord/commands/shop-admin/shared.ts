import type { AutocompleteInteraction, ChatInputCommandInteraction } from "discord.js";

import { errorPanel } from "@/discord/ui/panels.ts";
import { nameChoices } from "@/discord/commands/shop/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { parseDuration } from "@/domain/shop/shop-catalog.ts";
import type { BoostTarget, ItemEffect, ItemKind } from "@/domain/shop/shop-types.ts";

/** Propose les articles du serveur (archivés compris si `includeArchived`), à partir de la saisie. */
export async function itemAutocomplete(interaction: AutocompleteInteraction, { shopService }: HandlerContext): Promise<void> {
  const { items } = await shopService.catalog(guildIdOf(interaction));

  await interaction.respond(nameChoices(items, interaction.options.getFocused()));
}

/** La durée saisie (« 7d ») en secondes ; `null` si absente ; lève `undefined` si invalide (voir `readEffect`). */
function readDuration(interaction: ChatInputCommandInteraction): number | null | "invalid" {
  const raw = interaction.options.getString("duration");

  if (raw === null) {
    return null;
  }

  return parseDuration(raw) ?? "invalid";
}

export type EffectRead = Readonly<{ effect: ItemEffect }> | Readonly<{ problem: string }>;

/**
 * L'effet qu'expriment les options de `/shop-admin add` pour un type d'article. Rôle et boost viennent de leurs options ;
 * un consommable choisit son effet. Une option manquante ou une durée invalide devient un message précis.
 */
export function readEffect(interaction: ChatInputCommandInteraction, kind: ItemKind): EffectRead {
  const text = messages.shopAdmin.errors;
  const duration = readDuration(interaction);

  if (duration === "invalid") {
    return { problem: text.badDuration };
  }

  const kindOfEffect = kind === "consumable" ? interaction.options.getString("effect") : kind;

  switch (kindOfEffect) {
    case "object":
      return { effect: { type: "none" } };
    case "role": {
      const role = interaction.options.getRole("role");

      return role ? { effect: { type: "role", roleId: role.id, durationSeconds: duration } } : { problem: text.missing("role") };
    }
    case "boost": {
      const percent = interaction.options.getInteger("boost-percent");
      const target = interaction.options.getString("boost-target") ?? "all";

      if (percent === null) {
        return { problem: text.missing("boost-percent") };
      }

      if (duration === null) {
        return { problem: text.missing("duration") };
      }

      return {
        effect: {
          type: "boost",
          targets: target === "all" ? (["work", "daily", "interest"] as const) : ([target] as readonly BoostTarget[]),
          percent,
          durationSeconds: duration,
        },
      };
    }
    case "money": {
      const min = interaction.options.getInteger("money-min");
      const max = interaction.options.getInteger("money-max") ?? min;

      return min === null || max === null ? { problem: text.missing("money-min") } : { effect: { type: "money", min, max } };
    }
    case "work_reset":
      return { effect: { type: "work_reset" } };
    case "tax_shield":
      return duration === null ? { problem: text.missing("duration") } : { effect: { type: "tax_shield", durationSeconds: duration } };
    default:
      return { problem: text.missing("effect") };
  }
}

export async function refuse(interaction: ChatInputCommandInteraction, title: string, description: string): Promise<void> {
  await respondPrivately(interaction, errorPanel({ category: "admin", title, description }));
}
