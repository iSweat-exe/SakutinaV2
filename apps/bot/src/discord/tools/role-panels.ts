import { ButtonStyle, ButtonBuilder, ActionRowBuilder, type Client, type MessageActionRowComponentBuilder } from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { editPosted, post } from "@/discord/ui/replies.ts";
import type { ToolsStore } from "@/domain/tools/tools-store.ts";
import type { RolePanel } from "@/domain/tools/tools-types.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.rolePanel;

/** Le message du panneau : un bouton par rôle, 5 par rangée. L'identifiant du bouton porte le panneau et le rôle. */
export function renderRolePanel(panel: RolePanel): Panel {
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

  return createPanel({
    category: "community",
    title: panel.title,
    description: [panel.description, panel.mode === "single" ? text.singleHint : text.hint].filter(Boolean).join("\n\n"),
    rows,
  });
}

/**
 * Applique ce que le panneau web a demandé : publie les nouveaux panneaux, met à jour ceux qui ont changé, retire ceux
 * qu'on a supprimés. Le panneau web n'a aucun accès à Discord : c'est ce passage qui exécute sa demande.
 */
export async function syncRolePanels(client: Client, store: ToolsStore): Promise<void> {
  for (const panel of await store.rolePanelsToSync()) {
    const channel = client.channels.cache.get(panel.channelId) ?? (await client.channels.fetch(panel.channelId).catch(() => null));

    try {
      if (panel.status === "removing") {
        if (channel?.isSendable() && panel.messageId) {
          await channel.messages.delete(panel.messageId).catch(() => undefined);
        }

        await store.deleteRolePanel(panel.id);
        continue;
      }

      if (!channel?.isSendable()) {
        await store.markRolePanel(panel.id, "failed", null);
        continue;
      }

      const rendered = renderRolePanel(panel);

      if (panel.messageId) {
        await editPosted(channel, panel.messageId, rendered).catch(async () => {
          // Le message a été supprimé à la main : on le republie.
          const message = await post(channel, rendered);
          await store.markRolePanel(panel.id, "posted", message.id);
        });
        await store.markRolePanel(panel.id, "posted", null);
      } else {
        const message = await post(channel, rendered);
        await store.markRolePanel(panel.id, "posted", message.id);
      }
    } catch (error) {
      logger.warn("Could not publish a role panel", { panelId: panel.id, error: error instanceof Error ? error.message : String(error) });
      await store.markRolePanel(panel.id, "failed", null).catch(() => undefined);
    }
  }
}
