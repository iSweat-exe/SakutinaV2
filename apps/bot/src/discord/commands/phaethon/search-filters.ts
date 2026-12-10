import { ActionRowBuilder, UserSelectMenuBuilder, type MessageActionRowComponentBuilder } from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow, selectRow } from "@/discord/ui/controls.ts";
import type { MemberTagId } from "@/domain/insights/member-tags.ts";
import type { SearchCriteria, SearchSort } from "@/domain/phaethon/phaethon-types.ts";

export const SEARCH_TAGS: readonly MemberTagId[] = ["new", "active", "inactive", "chatty", "voice-regular", "social", "media-sharer"];
export const SEARCH_SORTS: readonly SearchSort[] = ["messages", "voice", "social", "recent"];

const text = messages.phaethon.search;

/** Les filtres de la recherche : étiquette, tri et membre par menus, noctambules par bouton, seuils par formulaire. */
export function searchFilterRows(criteria: SearchCriteria, ownerId: string): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
  const id = (action: string) => encodeId("ps", action, ownerId);
  const editor = text.editor;
  const user = new UserSelectMenuBuilder().setCustomId(id("user")).setPlaceholder(editor.userPlaceholder).setMinValues(0).setMaxValues(1);

  if (criteria.talksTo) user.setDefaultUsers(criteria.talksTo);

  return [
    selectRow({
      id: id("tag"),
      placeholder: editor.tagPlaceholder,
      options: [
        { label: editor.anyTag, value: "any", selected: !criteria.tag },
        ...SEARCH_TAGS.map((tag) => ({ label: text.tagNames[tag], value: tag, selected: criteria.tag === tag })),
      ],
    }),
    selectRow({
      id: id("sort"),
      placeholder: editor.sortPlaceholder,
      options: SEARCH_SORTS.map((sort) => ({ label: text.sorts[sort], value: sort, selected: criteria.sort === sort })),
    }),
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(user),
    buttonRow(
      button({ id: id("thresholds"), label: editor.buttons.thresholds }),
      button({ id: id("night"), label: editor.buttons.nightOwl, intent: criteria.nightOwl ? "primary" : "neutral" }),
      button({ id: id("reset"), label: editor.buttons.reset }),
      button({ id: id("run"), label: editor.buttons.run, intent: "success" }),
    ),
  ];
}
