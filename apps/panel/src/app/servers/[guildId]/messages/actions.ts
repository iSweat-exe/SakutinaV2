"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { failureOf, isText, type SaveResult } from "@/lib/panel-db/tools/save-result";
import { deleteCustomMessage, setCustomMessage } from "@/lib/panel-db/tools/tools";
import type { CustomMessageInput } from "@/lib/panel-db/tools/tools-schema";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Creates or updates an automatic reply. The database enforces the name format, the limit of 50 and the cooldown range. */
export async function saveCustomMessage(guildId: string, item: CustomMessageInput): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    !(item?.id === null || (typeof item?.id === "string" && UUID.test(item.id))) ||
    typeof item.name !== "string" ||
    !/^[a-z0-9_-]{1,32}$/i.test(item.name) ||
    !isText(item.trigger, 1, 100) ||
    !["exact", "contains", "starts"].includes(item.match) ||
    !isText(item.response, 1, 1500) ||
    typeof item.enabled !== "boolean" ||
    !Number.isInteger(item.cooldownSeconds) ||
    item.cooldownSeconds < 0 ||
    item.cooldownSeconds > 3600
  ) {
    return {
      ok: false,
      error: "invalid",
      message:
        "A name (letters, digits, - and _), a trigger (100 characters) and a reply (1500) are required; the cooldown is 0 to 3600 seconds.",
    };
  }

  try {
    await setCustomMessage(id, { ...item, name: item.name.toLowerCase(), trigger: item.trigger.trim(), response: item.response.trim() });

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}

export async function removeCustomMessage(guildId: string, messageId: string): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (!UUID.test(messageId)) {
    return { ok: false, error: "invalid", message: "That message does not exist." };
  }

  try {
    await deleteCustomMessage(id, messageId);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}
