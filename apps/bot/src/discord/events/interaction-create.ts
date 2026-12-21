import {
  Events,
  MessageFlags,
  PermissionFlagsBits,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
} from "discord.js";

import { allowsDirectMessages, commandPath, findCommand } from "@/discord/commands/index.ts";
import { parseId } from "@/discord/components/custom-id.ts";
import { findComponentHandler } from "@/discord/components/index.ts";
import { defineEvent } from "@/discord/events/types.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respondPrivately, type Repliable } from "@/discord/ui/replies.ts";
import { InFlightGate, withSlowWatchdog } from "@/shared/concurrency.ts";
import { logger } from "@/shared/logger.ts";
import type { GuildSettings } from "@/domain/guilds/guild-types.ts";
import { hasRole, resolveRole, type Role } from "@/domain/permissions/permissions.ts";

type GuildInteraction = AutocompleteInteraction | ChatInputCommandInteraction | MessageComponentInteraction | ModalSubmitInteraction;

/** Rôle du bot : permissions Discord du membre, plus les rôles déclarés dans les réglages du serveur. */
function roleOf(interaction: GuildInteraction, settings: GuildSettings): Role {
  const memberRoles = interaction.member?.roles;

  return resolveRole(
    {
      isGuildOwner: interaction.guild?.ownerId === interaction.user.id,
      hasAdministrator: interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) === true,
      canModerate: interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers) === true,
      memberRoleIds: Array.isArray(memberRoles) ? memberRoles : (memberRoles?.cache.map((role) => role.id) ?? []),
    },
    settings,
  );
}

/** Hors serveur, personne n'a de rôle du bot : seules les commandes ouvertes à tous (`member`) y sont proposées. */
async function roleIn(context: HandlerContext, interaction: GuildInteraction): Promise<Role> {
  return interaction.guildId ? roleOf(interaction, await context.guildService.settings(interaction.guildId)) : "member";
}

async function refuse(interaction: Repliable, title: string, description: string): Promise<void> {
  await respondPrivately(interaction, errorPanel({ category: "general", title, description }));
}

/** Commandes simultanées d'un même membre : au-delà, on refuse plutôt que d'empiler des requêtes sur la base. */
export const MEMBER_COMMANDS_IN_FLIGHT = 3;
/** Délai après lequel une commande encore muette est accusée (Discord invalide l'interaction à 3 s). */
export const AUTO_DEFER_AFTER_MS = 2000;
const commandGate = new InFlightGate(MEMBER_COMMANDS_IN_FLIGHT);

/** Accuse réception en privé si la commande n'a pas répondu à temps : mieux qu'un « l'application ne répond pas ». */
async function deferIfSilent(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }
}

async function handleCommand(context: HandlerContext, interaction: ChatInputCommandInteraction): Promise<void> {
  const command = findCommand(interaction.commandName, interaction.options.getSubcommand(false));

  if (!command) {
    return;
  }

  // Les commandes ne fonctionnent que sur un serveur (toutes les données sont rangées par serveur), sauf celles d'un
  // groupe `directMessages`, qui comptent par conversation.
  if (!interaction.guildId && !allowsDirectMessages(interaction.commandName)) {
    await refuse(interaction, messages.errors.wrongGuildTitle, messages.errors.wrongGuild);
    return;
  }

  const role = await roleIn(context, interaction);

  if (!hasRole(role, command.requiredRole)) {
    await refuse(interaction, messages.errors.unauthorizedTitle, messages.errors.unauthorized);
    return;
  }

  const release = commandGate.enter(interaction.user.id);

  if (!release) {
    context.healthService.recordBusyRefusal();
    await refuse(interaction, messages.errors.busyTitle, messages.errors.busy);
    return;
  }

  const startedAt = Date.now();
  const path = commandPath(interaction.commandName, interaction.options.getSubcommand(false));
  let ok = false;

  try {
    await withSlowWatchdog(
      () => command.execute(interaction, context, { role }),
      AUTO_DEFER_AFTER_MS,
      () => deferIfSilent(interaction),
    );
    ok = true;
  } catch (error) {
    context.telemetry.recordError("command", path, error, interaction.guildId);

    throw error;
  } finally {
    release();
    context.healthService.recordCommand(Date.now() - startedAt);
    context.telemetry.commandFinished(path, Date.now() - startedAt, ok);
  }
}

/** Complétion automatique d'une option : mêmes contrôles que la commande, sans réponse d'erreur (on ne propose rien). */
async function handleAutocomplete(context: HandlerContext, interaction: AutocompleteInteraction): Promise<void> {
  const command = findCommand(interaction.commandName, interaction.options.getSubcommand(false));

  if (!command?.autocomplete || (!interaction.guildId && !allowsDirectMessages(interaction.commandName))) {
    return;
  }

  const role = await roleIn(context, interaction);

  if (!hasRole(role, command.requiredRole)) {
    await interaction.respond([]);
    return;
  }

  await command.autocomplete(interaction, context, { role });
}

/**
 * Boutons, menus et modales : l'identifiant désigne l'espace de noms et le
 * propriétaire. Seul celui qui a lancé la commande peut utiliser ses contrôles.
 */
async function handleComponent(context: HandlerContext, interaction: MessageComponentInteraction | ModalSubmitInteraction): Promise<void> {
  const id = parseId(interaction.customId);
  const handler = id ? findComponentHandler(id.namespace) : undefined;

  if (!id || !handler) {
    return;
  }

  if (!interaction.guildId && !handler.directMessages) {
    await refuse(interaction, messages.errors.wrongGuildTitle, messages.errors.wrongGuild);
    return;
  }

  if (!handler.anyone && id.ownerId !== interaction.user.id) {
    await refuse(interaction, messages.errors.notYoursTitle, messages.errors.notYours);
    return;
  }

  try {
    await handler.handle(interaction, context, id, { role: await roleIn(context, interaction) });
  } catch (error) {
    context.telemetry.recordError("component", id.namespace, error, interaction.guildId);

    throw error;
  }
}

/** Route commandes, boutons, menus et modales après contrôle du serveur, du rôle et du propriétaire. */
export const interactionCreate = defineEvent({
  name: Events.InteractionCreate,
  async execute(context, interaction) {
    const leave = context.drain.enter();

    if (!leave) {
      if (interaction.isChatInputCommand() || interaction.isMessageComponent() || interaction.isModalSubmit()) {
        await refuse(interaction, messages.errors.restartingTitle, messages.errors.restarting).catch(() => undefined);
      }

      return;
    }

    try {
      if (interaction.isChatInputCommand()) {
        await handleCommand(context, interaction);
      } else if (interaction.isAutocomplete()) {
        await handleAutocomplete(context, interaction).catch((error: unknown) => {
          // Une complétion qui échoue ne montre rien : jamais de message d'erreur à l'utilisateur pendant qu'il tape.
          logger.warn("Autocomplete failed", { error: error instanceof Error ? error.message : String(error) });
        });
      } else if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
        await handleComponent(context, interaction);
      }
    } catch (error) {
      logger.error("Failed to handle Discord interaction", {
        interaction: interaction.isChatInputCommand()
          ? commandPath(interaction.commandName, interaction.options.getSubcommand(false))
          : "customId" in interaction
            ? interaction.customId
            : interaction.type,
        error: error instanceof Error ? error.message : String(error),
      });

      if (interaction.isChatInputCommand() || interaction.isMessageComponent() || interaction.isModalSubmit()) {
        await refuse(interaction, messages.errors.internalTitle, messages.errors.internal).catch(() => undefined);
      }
    } finally {
      leave();
    }
  },
});
