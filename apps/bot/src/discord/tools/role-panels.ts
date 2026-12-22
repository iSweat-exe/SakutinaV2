import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  DiscordAPIError,
  RESTJSONErrorCodes,
  StringSelectMenuBuilder,
  type Client,
  type MessageActionRowComponentBuilder,
  type SendableChannels,
} from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import { messages } from "@/discord/messages.ts";
import { roleDurationText } from "@/discord/roles/role-job-panels.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { editPosted, post } from "@/discord/ui/replies.ts";
import type { ToolsStore } from "@/domain/tools/tools-store.ts";
import type { RolePanel } from "@/domain/tools/tools-types.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.rolePanel;
/** Menus handled by one pass, all servers together. */
const SYNC_BATCH = 20;

function buttonRows(panel: RolePanel): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

  for (let start = 0; start < panel.items.length; start += 5) {
    rows.push(
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        panel.items.slice(start, start + 5).map((item) =>
          new ButtonBuilder()
            .setCustomId(encodeId("rp", "toggle", "0", panel.id, item.roleId))
            .setLabel(item.label)
            .setStyle(ButtonStyle.Secondary),
        ),
      ),
    );
  }

  return rows;
}

function selectRows(panel: RolePanel): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
  const count = panel.items.length;

  if (count === 0) {
    return [];
  }

  const limited = (panel.mode === "toggle" || panel.mode === "add") && panel.maxRoles > 0;
  const max = panel.mode === "single" ? 1 : limited ? Math.min(panel.maxRoles, count) : count;
  const menu = new StringSelectMenuBuilder()
    .setCustomId(encodeId("rp", "pick", "0", panel.id))
    .setPlaceholder(text.placeholder)
    .setMinValues(1)
    .setMaxValues(max)
    .addOptions(
      panel.items.map((item) => ({
        label: item.label,
        value: item.roleId,
        ...(item.durationSeconds ? { description: text.lasts(roleDurationText(item.durationSeconds)) } : {}),
      })),
    );

  return [new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(menu)];
}

/** The list under the text: what each emoji stands for, or how long each role lasts. */
function roleLines(panel: RolePanel): string {
  if (panel.kind === "reaction") {
    return panel.items
      .map((item) => {
        const line = `${item.emoji} <@&${item.roleId}>`;

        return item.durationSeconds ? `${line} · ${text.lasts(roleDurationText(item.durationSeconds))}` : line;
      })
      .join("\n");
  }

  return panel.kind === "button"
    ? panel.items
        .filter((item) => item.durationSeconds)
        .map((item) => `<@&${item.roleId}> · ${text.lasts(roleDurationText(item.durationSeconds!))}`)
        .join("\n")
    : "";
}

/** The menu's message: buttons or a dropdown whose identifiers carry the menu, or a list of emojis to react with. */
export function renderRolePanel(panel: RolePanel): Panel {
  const limit = (panel.mode === "toggle" || panel.mode === "add") && panel.maxRoles > 0 ? text.limitHint(panel.maxRoles) : null;
  const hint = panel.items.length === 0 ? text.empty : [text.hint(panel.kind, panel.mode), limit].filter(Boolean).join(" ");
  const rows = panel.kind === "button" ? buttonRows(panel) : panel.kind === "select" ? selectRows(panel) : [];

  return createPanel({
    category: "community",
    title: panel.title,
    description: [panel.description, roleLines(panel), hint].filter(Boolean).join("\n\n"),
    rows,
  });
}

const isUnknownMessage = (error: unknown) => error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMessage;

/** Sets the bot's reactions to the menu's emojis, and clears those of roles no longer offered. */
async function syncReactions(client: Client, channel: SendableChannels, messageId: string, panel: RolePanel): Promise<void> {
  const message = await channel.messages.fetch(messageId);
  const wanted = panel.kind === "reaction" ? panel.items.map((item) => item.emoji).filter(Boolean) : [];

  for (const reaction of message.reactions.cache.values()) {
    if (reaction.me && !(reaction.emoji.name && wanted.includes(reaction.emoji.name))) {
      // Removing everyone's reaction needs « Manage Messages »; without it, the bot takes back its own.
      await reaction.remove().catch(() => reaction.users.remove(client.user?.id).catch(() => undefined));
    }
  }

  for (const emoji of wanted) {
    if (!message.reactions.cache.get(emoji)?.me) {
      await message.react(emoji);
    }
  }
}

async function publish(client: Client, store: ToolsStore, panel: RolePanel): Promise<void> {
  const fetchChannel = async (id: string) => client.channels.cache.get(id) ?? (await client.channels.fetch(id).catch(() => null));
  const oldChannelId = panel.postedChannelId ?? panel.channelId;
  const removeOld = async () => {
    const old = await fetchChannel(oldChannelId);

    if (old?.isSendable() && panel.messageId) {
      await old.messages.delete(panel.messageId).catch(() => undefined);
    }
  };

  if (panel.status === "removing") {
    await removeOld();
    await store.deleteRolePanel(panel.id);
    return;
  }

  const channel = await fetchChannel(panel.channelId);

  if (!channel?.isSendable()) {
    await store.recordRolePanelSync(panel.id, panel.revision, { status: "failed", message: null });
    return;
  }

  const rendered = renderRolePanel(panel);
  let messageId = panel.messageId;

  // A new channel, or « Post menu » again: the old message must not stay live.
  if (messageId && (panel.repost || oldChannelId !== panel.channelId)) {
    await removeOld();
    messageId = null;
  }

  if (messageId) {
    await editPosted(channel, messageId, rendered).catch((error: unknown) => {
      // Deleted by hand: posted again. Any other refusal must not create a second copy.
      if (!isUnknownMessage(error)) {
        throw error;
      }

      messageId = null;
    });
  }

  let message: Readonly<{ messageId: string; channelId: string }> | null = null;

  if (!messageId) {
    messageId = (await post(channel, rendered)).id;
    message = { messageId, channelId: panel.channelId };
    // Recorded at once: a failure below (reactions) must not post a second copy at the next pass.
    await store.recordRolePanelSync(panel.id, -1, { status: "posted", message });
  }

  if (panel.kind === "reaction" || panel.messageId) {
    await syncReactions(client, channel, messageId, panel);
  }

  await store.recordRolePanelSync(panel.id, panel.revision, { status: "posted", message });
}

/**
 * Applies what the web panel asked: posts new menus, updates changed ones, removes deleted ones. The panel has no access
 * to Discord: this pass carries out its requests.
 */
export async function syncRolePanels(client: Client, store: ToolsStore, published?: (guildId: string) => void): Promise<void> {
  for (const panel of await store.rolePanelsToSync(SYNC_BATCH)) {
    try {
      await publish(client, store, panel);
    } catch (error) {
      logger.warn("Could not publish a role panel", { panelId: panel.id, error: error instanceof Error ? error.message : String(error) });
      await store.recordRolePanelSync(panel.id, panel.revision, { status: "failed", message: null }).catch(() => undefined);
    } finally {
      published?.(panel.guildId);
    }
  }
}
