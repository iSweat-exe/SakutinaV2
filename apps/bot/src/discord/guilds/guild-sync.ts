import { ChannelType, PermissionFlagsBits, type Guild } from "discord.js";

import type { ToolsService } from "@/domain/tools/tools-service.ts";
import type { GuildCategoryEntry, GuildRoleEntry } from "@/domain/tools/tools-types.ts";
import type { GuildService } from "@/domain/guilds/guild-service.ts";
import type { BotGuild, GuildChannelEntry } from "@/domain/guilds/guild-types.ts";
import { logger } from "@/shared/logger.ts";

/** Un changement de rôles arrive souvent en rafale : on attend qu'elle se calme avant d'écrire. */
const SYNC_DELAY_MS = 5_000;

/** Ce que le panneau affiche d'un serveur. */
export function snapshotGuild(guild: Guild): BotGuild {
  const bots = guild.members?.cache.filter((member) => member.user.bot).size;

  return {
    guildId: guild.id,
    name: guild.name,
    icon: guild.icon,
    banner: guild.banner,
    ownerId: guild.ownerId,
    memberCount: guild.memberCount,
    ...(bots === undefined ? {} : { humanCount: Math.max(guild.memberCount - bots, 0) }),
  };
}

/**
 * Membres qui peuvent gérer le serveur : un de leurs rôles donne Administrateur ou « Gérer le
 * serveur ». Lit le cache des membres (rempli au démarrage par `guild.members.fetch()`).
 * Le propriétaire n'y figure pas forcément : il est connu par `owner_id`.
 */
export function managerIdsOf(guild: Guild): string[] {
  const ids = new Set<string>();

  for (const role of guild.roles.cache.values()) {
    if (role.permissions.any([PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild])) {
      for (const member of role.members.values()) {
        if (!member.user.bot) {
          ids.add(member.id);
        }
      }
    }
  }

  return [...ids];
}

/** Salons textuels (texte, annonces) où le bot peut voir et écrire : les candidats au salon d'alertes. */
export function writableChannelsOf(guild: Guild): GuildChannelEntry[] {
  const me = guild.members.me;

  if (!me) {
    return [];
  }

  return [...guild.channels.cache.values()].flatMap((channel) => {
    if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) {
      return [];
    }

    const can = channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]) ?? false;

    return can
      ? [
          {
            channelId: channel.id,
            name: channel.name,
            category: channel.parent?.name ?? null,
            position: channel.rawPosition + (channel.parent?.rawPosition ?? 0) * 1_000,
          },
        ]
      : [];
  });
}

/**
 * Salons vocaux que le bot voit, candidats au salon d'origine des vocaux temporaires. Vide si le bot ne peut pas créer de
 * salons ni déplacer de membres : le panneau ne propose rien qui ne pourrait pas fonctionner.
 */
export function voiceChannelsOf(guild: Guild): GuildChannelEntry[] {
  const me = guild.members.me;

  if (!me?.permissions.has([PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers])) {
    return [];
  }

  return [...guild.channels.cache.values()].flatMap((channel) =>
    channel.type === ChannelType.GuildVoice && channel.permissionsFor(me)?.has(PermissionFlagsBits.ViewChannel)
      ? [
          {
            channelId: channel.id,
            name: channel.name,
            category: channel.parent?.name ?? null,
            position: channel.rawPosition + (channel.parent?.rawPosition ?? 0) * 1_000,
          },
        ]
      : [],
  );
}

/**
 * Rôles que le bot voit (sauf @everyone et ceux des intégrations) : candidats aux rôles d'accueil, de support et des panneaux de
 * rôles. `assignable` = ordinaire, sous le rôle le plus haut du bot, sans permission d'administration, et le bot peut les gérer.
 */
export function rolesOf(guild: Guild): GuildRoleEntry[] {
  const me = guild.members.me;
  const canManage = me?.permissions.has(PermissionFlagsBits.ManageRoles) ?? false;
  const top = me?.roles.highest.position ?? 0;
  const risky =
    PermissionFlagsBits.Administrator | PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ManageRoles | PermissionFlagsBits.BanMembers;

  return [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed)
    .map((role) => ({
      roleId: role.id,
      name: role.name,
      color: role.color,
      position: role.position,
      assignable: canManage && role.position < top && !role.permissions.has(risky),
    }));
}

/** Catégories de salons, où les tickets sont créés. */
export function categoriesOf(guild: Guild): GuildCategoryEntry[] {
  return [...guild.channels.cache.values()]
    .filter((channel) => channel.type === ChannelType.GuildCategory)
    .map((channel) => ({ categoryId: channel.id, name: channel.name, position: channel.rawPosition }));
}

/** Tient à jour, pour chaque serveur, sa fiche, ses gestionnaires (accès au panneau) et les salons où le bot écrit. */
export class GuildSync {
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly guildService: GuildService,
    private readonly toolsService?: ToolsService,
  ) {}

  /** Écrit tout de suite (arrivée du bot, démarrage). */
  async syncNow(guild: Guild): Promise<void> {
    this.cancel(guild.id);

    try {
      await this.guildService.sync(snapshotGuild(guild), managerIdsOf(guild), writableChannelsOf(guild), voiceChannelsOf(guild));
      await this.toolsService?.syncDirectory(guild.id, rolesOf(guild), categoriesOf(guild));
    } catch (error) {
      logger.warn("Guild sync failed", {
        guildId: guild.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Écrit quelques secondes plus tard, une seule fois par rafale (rôles, membres, renommage). */
  schedule(guild: Guild): void {
    this.cancel(guild.id);
    this.pending.set(
      guild.id,
      setTimeout(() => {
        this.pending.delete(guild.id);
        void this.syncNow(guild);
      }, SYNC_DELAY_MS),
    );
  }

  async remove(guildId: string): Promise<void> {
    this.cancel(guildId);
    await this.guildService.remove(guildId);
  }

  stop(): void {
    for (const timer of this.pending.values()) {
      clearTimeout(timer);
    }

    this.pending.clear();
  }

  private cancel(guildId: string): void {
    const timer = this.pending.get(guildId);

    if (timer) {
      clearTimeout(timer);
      this.pending.delete(guildId);
    }
  }
}
