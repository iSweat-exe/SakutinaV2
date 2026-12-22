import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandSubcommandBuilder } from "discord.js";

import { neverHandedOut } from "@/discord/roles/role-safety.ts";
import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { post, respondPrivately } from "@/discord/ui/replies.ts";
import { renderGate } from "@/discord/verification/gate-message.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.verification;
const MAX_GATES = 10;

/** `/verification create` : publie le bouton « Vérifier » dans un salon et choisit le rôle donné à ceux qui réussissent. */
export const verificationCreateCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("create")
    .setDescription(text.description)
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription(text.channelOption)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true),
    )
    .addRoleOption((option) => option.setName("role").setDescription(text.roleOption).setRequired(true))
    .addStringOption((option) => option.setName("title").setDescription(text.titleOption).setMaxLength(80))
    .addStringOption((option) => option.setName("label").setDescription(text.labelOption).setMaxLength(40))
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, { verificationService }) {
    const fail = (title: string, description: string) =>
      respondPrivately(interaction, errorPanel({ category: "admin", title, description }));

    if (!verificationService.available) {
      await fail(text.unavailableTitle, text.unavailable);
      return;
    }

    const guild = interaction.guild;
    const guildId = guildIdOf(interaction);
    const channel = interaction.options.getChannel("channel", true);
    const role = interaction.options.getRole("role", true);
    const me = guild?.members.me;
    const target = guild?.channels.cache.get(channel.id);

    if (!guild || !me || !target?.isSendable() || !me.permissionsIn(target.id).has(PermissionFlagsBits.SendMessages)) {
      await fail(text.failedTitle, text.badChannel);
      return;
    }

    const guildRole = guild.roles.cache.get(role.id);

    if (!guildRole || neverHandedOut(guildRole) || guildRole.position >= me.roles.highest.position) {
      await fail(text.failedTitle, text.badRole);
      return;
    }

    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      await fail(text.failedTitle, text.missingPermission);
      return;
    }

    if ((await verificationService.gates(guildId)).filter((gate) => gate.enabled).length >= MAX_GATES) {
      await fail(text.failedTitle, text.tooMany);
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    let gateId: string | null = null;

    try {
      const gate = await verificationService.createGate({
        guildId,
        channelId: target.id,
        roleId: guildRole.id,
        title: interaction.options.getString("title")?.trim() || text.defaultTitle,
        buttonLabel: interaction.options.getString("label")?.trim() || text.defaultLabel,
        createdBy: interaction.user.id,
      });
      gateId = gate.id;
      const message = await post(target, renderGate(gate, guild.name));
      await verificationService.setGateMessage(gate.id, message.id);

      await respondPrivately(
        interaction,
        successPanel({ category: "admin", title: text.createdTitle, description: text.created(`<#${target.id}>`, `<@&${guildRole.id}>`) }),
      );
    } catch (error) {
      if (gateId) {
        await verificationService.setGateEnabled(gateId, false).catch(() => undefined);
      }

      logger.warn("Could not publish a verification gate", { guildId, error: error instanceof Error ? error.message : String(error) });
      await fail(text.failedTitle, text.failed);
    }
  },
};
