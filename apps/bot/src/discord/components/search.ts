import { LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from "discord.js";

import { recordAudit } from "@/discord/audit.ts";
import { encodeId } from "@/discord/components/custom-id.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { freshCriteria } from "@/discord/commands/phaethon/search.ts";
import { SEARCH_SORTS, SEARCH_TAGS, searchFilterRows } from "@/discord/commands/phaethon/search-filters.ts";
import { buildSearchPanel, describeCriteria } from "@/discord/commands/phaethon/search-panel.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respondPrivately, update } from "@/discord/ui/replies.ts";
import { hasRole } from "@/domain/permissions/permissions.ts";
import type { SearchCriteria, SearchHit } from "@/domain/phaethon/phaethon-types.ts";

const LIMIT = 15;
const text = messages.phaethon.search;
const editor = text.editor;

/** Seuils saisis dans le formulaire : (clé du critère, champ, libellé, bornes). */
const THRESHOLDS = [
  ["minMessages", "minMessages", editor.modal.minMessages, 1, 1_000_000],
  ["minVoiceHours", "minVoiceHours", editor.modal.minVoiceHours, 1, 100_000],
  ["joinedWithinDays", "joinedWithin", editor.modal.joinedWithin, 1, 365],
  ["inactiveDays", "inactiveDays", editor.modal.inactiveDays, 1, 365],
] as const;

function thresholdsModal(criteria: SearchCriteria, ownerId: string): ModalBuilder {
  const field = (id: string, label: string, value: string, max: number) => {
    const input = new TextInputBuilder().setCustomId(id).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(max);

    if (value !== "") input.setValue(value);

    return new LabelBuilder().setLabel(label).setTextInputComponent(input);
  };

  return new ModalBuilder()
    .setCustomId(encodeId("ps", "form", ownerId))
    .setTitle(editor.modal.title)
    .addLabelComponents(
      ...THRESHOLDS.map(([key, name, label]) => field(name, label, criteria[key] === undefined ? "" : String(criteria[key]), 7)),
      field("game", editor.modal.game, criteria.game ?? "", 50),
    );
}

/** Retire `key` du critère (les critères sont en lecture seule : on en refait un). */
function without(criteria: SearchCriteria, key: keyof SearchCriteria): SearchCriteria {
  const { [key]: _removed, ...rest } = criteria;

  return rest as SearchCriteria;
}

/**
 * Recherche Phaéthon : le message porte les filtres ; chaque réglage et chaque recherche le modifient, aucun message
 * n'est ajouté. Les critères sont gardés en mémoire (30 min) ; toute recherche lancée est journalisée.
 */
export const searchComponents: ComponentHandler = {
  namespace: "ps",
  async handle(interaction, context, id, invoker) {
    if (!hasRole(invoker.role, "admin")) {
      return;
    }

    const guildId = guildIdOf(interaction);
    const ownerId = id.ownerId;
    let criteria = context.searchDrafts.get(guildId, ownerId);

    if (!criteria) {
      await update(interaction, errorPanel({ category: "tracking", title: editor.expiredTitle, description: editor.expired }));
      return;
    }

    const show = async (hits: readonly SearchHit[] | null = null) => {
      context.searchDrafts.open(guildId, ownerId, criteria!);
      await update(interaction, buildSearchPanel(hits, criteria!, searchFilterRows(criteria!, ownerId)));
    };

    if (interaction.isStringSelectMenu()) {
      const value = interaction.values[0] ?? "";

      if (id.action === "tag") {
        criteria = (SEARCH_TAGS as readonly string[]).includes(value)
          ? { ...criteria, tag: value as (typeof SEARCH_TAGS)[number] }
          : without(criteria, "tag");
      } else if (id.action === "sort" && (SEARCH_SORTS as readonly string[]).includes(value)) {
        criteria = { ...criteria, sort: value as (typeof SEARCH_SORTS)[number] };
      }

      await show();
      return;
    }

    if (interaction.isUserSelectMenu()) {
      const userId = interaction.values[0];

      criteria = userId ? { ...criteria, talksTo: userId } : without(criteria, "talksTo");
      await show();
      return;
    }

    if (interaction.isButton()) {
      if (id.action === "thresholds") {
        await interaction.showModal(thresholdsModal(criteria, ownerId));
      } else if (id.action === "night") {
        criteria = criteria.nightOwl ? without(criteria, "nightOwl") : { ...criteria, nightOwl: true };
        await show();
      } else if (id.action === "reset") {
        criteria = freshCriteria();
        await show();
      } else if (id.action === "run") {
        const hits = await context.phaethonService.search(guildId, criteria, LIMIT);

        await recordAudit(context, guildId, "profile.searched", interaction.user.id, null, {
          criteria: describeCriteria(criteria),
          results: hits.length,
        });
        await show(hits);
      }

      return;
    }

    if (interaction.isModalSubmit() && id.action === "form") {
      let next = criteria;

      for (const [key, name, label, min, max] of THRESHOLDS) {
        const raw = interaction.fields.getTextInputValue(name).trim();

        next = without(next, key);

        if (raw === "") continue;

        const value = /^\d{1,7}$/.test(raw) ? Number(raw) : NaN;

        if (!(value >= min && value <= max)) {
          await respondPrivately(
            interaction,
            errorPanel({ category: "tracking", title: editor.invalidTitle, description: editor.invalid(label) }),
          );
          return;
        }

        next = { ...next, [key]: value };
      }

      const game = interaction.fields.getTextInputValue("game").trim();

      criteria = game === "" ? without(next, "game") : { ...next, game };
      await show();
    }
  },
};
