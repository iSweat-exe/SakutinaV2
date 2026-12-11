import type { GuildMember } from "discord.js";

import type { ComponentHandler } from "@/discord/components/handler.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { rolesToDrop } from "@/domain/tools/tools-rules.ts";

const text = messages.rolePanel;

/** Boutons des panneaux de rôles : prendre ou rendre le rôle du bouton, sans toucher aux autres rôles du membre. */
export const rolePanelComponents: ComponentHandler = {
  namespace: "rp",
  anyone: true,
  async handle(interaction, { toolsService }, id) {
    const member = interaction.member as GuildMember | null;
    const [panelId, roleId] = id.args;

    if (!interaction.isButton() || !interaction.guild || !member || !panelId || !roleId) {
      return;
    }

    const panel = await toolsService.store.rolePanel(panelId);
    const item = panel?.items.find((entry) => entry.roleId === roleId);

    if (!panel || panel.guildId !== interaction.guildId || !item) {
      await respondPrivately(interaction, errorPanel({ category: "community", title: text.unknownTitle, description: text.unknown }));
      return;
    }

    const name = `<@&${roleId}>`;

    try {
      if (member.roles.cache.has(roleId)) {
        await member.roles.remove(roleId, "Panneau de rôles");
        await respondPrivately(interaction, successPanel({ category: "community", title: text.okTitle, description: text.lost(name) }));
        return;
      }

      const drop = rolesToDrop(
        panel.mode,
        panel.items.map((entry) => entry.roleId),
        new Set(member.roles.cache.keys()),
        roleId,
      );

      if (drop.length > 0) {
        await member.roles.remove(drop, "Panneau de rôles (un seul rôle)");
      }

      await member.roles.add(roleId, "Panneau de rôles");
      await respondPrivately(interaction, successPanel({ category: "community", title: text.okTitle, description: text.gained(name) }));
    } catch {
      await respondPrivately(interaction, errorPanel({ category: "community", title: text.failedTitle, description: text.failed }));
    }
  },
};
