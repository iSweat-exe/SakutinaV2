"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { failureOf, isIdList, isIdOrNull, isText, type SaveResult } from "@/lib/panel-db/tools/save-result";
import { setTickets } from "@/lib/panel-db/tools/tools";
import type { TicketsSettings } from "@/lib/panel-db/tools/tools-schema";

/** Saves the ticket settings. The database decides who may and that every role, channel and category is one the bot knows. */
export async function saveTickets(guildId: string, change: TicketsSettings): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof change?.enabled !== "boolean" ||
    !isIdOrNull(change.categoryId) ||
    !isIdList(change.supportRoleIds, 10) ||
    !isIdOrNull(change.logChannelId) ||
    !Number.isInteger(change.maxOpen) ||
    change.maxOpen < 1 ||
    change.maxOpen > 5 ||
    !isText(change.panelTitle, 1, 80) ||
    !isText(change.panelText, 1, 300)
  ) {
    return { ok: false, error: "invalid", message: "Check the fields: a title (80 characters) and a text (300) are required." };
  }

  if (change.enabled && change.supportRoleIds.length === 0) {
    return { ok: false, error: "invalid", message: "Pick at least one support role before turning tickets on." };
  }

  try {
    await setTickets(id, { ...change, panelTitle: change.panelTitle.trim(), panelText: change.panelText.trim() });

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}
