import {
  ChannelType,
  OverwriteType,
  PermissionFlagsBits,
  type Guild,
  type GuildChannelCreateOptions,
  type NonThreadGuildBasedChannel,
  type OverwriteResolvable,
  type Role,
} from "discord.js";

import { messages } from "@/discord/messages.ts";
import { planRestore, resolveId, type CurrentState, type RestoreScope } from "@/domain/anti-nuke/restore-plan.ts";
import type { AntiNukeStore, RestorePatch } from "@/domain/anti-nuke/anti-nuke-store.ts";
import type { NukeItem, RestoreJob, Snapshot, SnapshotChannel, SnapshotHolder } from "@/domain/anti-nuke/anti-nuke-types.ts";
import type { SanctionService } from "@/domain/moderation/sanction-service.ts";
import { logger } from "@/shared/logger.ts";

/** Holders read per query, and re-added between two saves of the progress. */
const HOLDER_PAGE = 500;
const CURSOR_EVERY = 25;
/** Discord error codes meaning the thing to undo is already gone. */
const ALREADY_GONE = new Set([10_003, 10_007, 10_011, 10_013, 10_026]);

export type RestoreResult = Readonly<{ channels: number; roles: number; unbanned: number; failed: number }>;

type Dependencies = Readonly<{ store: AntiNukeStore; sanctionService: SanctionService; clock: () => Date }>;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const gone = (error: unknown) => ALREADY_GONE.has((error as Readonly<{ code?: number }>).code ?? 0);

function currentState(guild: Guild): CurrentState {
  return {
    roles: [...guild.roles.cache.values()].map((role) => ({ id: role.id, permissions: role.permissions.bitfield.toString() })),
    channels: [...guild.channels.cache.values()].flatMap((channel) =>
      "permissionOverwrites" in channel
        ? [{ id: channel.id, parentId: channel.parentId, overwriteIds: [...channel.permissionOverwrites.cache.keys()] }]
        : [],
    ),
  };
}

/**
 * Remet le serveur d'après une photo : supprime ce que l'auteur a créé, recrée les rôles puis les salons, rend les rôles
 * à leurs porteurs, lève les bannissements et rétablit les réglages. Chaque recréation est notée (ancien → nouvel
 * identifiant) au fur et à mesure : après un redémarrage, la même fonction reprend sans rien refaire.
 */
export async function runRestore(guild: Guild, job: RestoreJob, dependencies: Dependencies): Promise<RestoreResult> {
  const { store, sanctionService, clock } = dependencies;
  const reason = messages.antiNuke.reasons.restore;
  const snapshot = await store.findSnapshot(job.snapshotId);
  const totals = { channels: job.restoredChannels, roles: job.restoredRoles, unbanned: job.unbanned, failed: 0 };
  const save = (patch: RestorePatch = {}) =>
    store.updateRestore(job.id, {
      restoredChannels: totals.channels,
      restoredRoles: totals.roles,
      unbanned: totals.unbanned,
      failed: totals.failed,
      ...patch,
    });

  if (!snapshot) {
    totals.failed += 1;
    await save({ status: "failed", finishedAt: clock() });
    return totals;
  }

  await save({ status: "running" });

  const items = !job.full && job.incidentId ? await store.items(job.incidentId) : await store.unresolvedItems(guild.id);
  const incident = job.incidentId ? await store.findIncident(job.incidentId) : null;
  const actors = new Set((incident?.actors ?? []).flatMap((actor) => (actor.actorId ? [actor.actorId] : [])));
  const map = new Map(await store.idMap(guild.id));
  const me = guild.members.me ?? (await guild.members.fetchMe());
  const administrator = me.permissions.has(PermissionFlagsBits.Administrator);
  // Discord refuses to grant, on a role or a channel, a permission the bot does not hold itself.
  const grantable = (value: string): bigint => (administrator ? BigInt(value) : BigInt(value) & me.permissions.bitfield);
  const attempt = async (what: string, run: () => Promise<void>): Promise<void> => {
    try {
      await run();
    } catch (error) {
      if (!gone(error)) {
        totals.failed += 1;
        logger.warn("Anti-nuke could not restore an item", { guildId: guild.id, what, error: errorText(error) });
      }
    }
  };
  const remember = async (oldId: string, newId: string): Promise<void> => {
    map.set(oldId, newId);
    await store.mapId(guild.id, oldId, newId);
    await store.remapReferences(guild.id, oldId, newId);
  };

  // After a restart the cache is partial: members' channel permissions would be silently dropped.
  if (guild.members.cache.size < guild.memberCount) {
    await guild.members.fetch().catch((error: unknown) => {
      logger.warn("Anti-nuke could not load the members", { guildId: guild.id, error: errorText(error) });
    });
  }

  await removeCreated(guild, job, items, reason, attempt);

  if (job.parts.roles) {
    for (const item of items.filter((entry) => entry.kind === "role_grant" && entry.memberId)) {
      await attempt("grant", async () => {
        await guild.members.removeRole({ user: item.memberId!, role: resolveId(map, item.targetId), reason });
      });
    }
  }

  const ids = (kind: NukeItem["kind"]) => new Set(items.filter((item) => item.kind === kind).map((item) => item.targetId));
  const scope: RestoreScope = job.full
    ? { full: true }
    : { full: false, deletedChannels: ids("channel_delete"), deletedRoles: ids("role_delete"), changedRoles: ids("role_permissions") };
  const plan = planRestore(snapshot.data, currentState(guild), map, job.parts, scope, guild.id);
  const recreated: { role: Role; position: number }[] = [];

  for (const saved of plan.roles) {
    await attempt("role", async () => {
      const role = await guild.roles.create({
        name: saved.name,
        color: saved.color,
        permissions: grantable(saved.permissions),
        hoist: saved.hoist,
        mentionable: saved.mentionable,
        reason,
      });
      recreated.push({ role, position: saved.position });
      totals.roles += 1;
      await remember(saved.id, role.id);
      await save();
    });
  }

  if (recreated.length > 0) {
    const ceiling = Math.max(1, me.roles.highest.position - 1);

    await attempt("role order", async () => {
      await guild.roles.setPositions(recreated.map(({ role, position }) => ({ role: role.id, position: Math.min(position, ceiling) })));
    });
  }

  for (const change of plan.permissions) {
    await attempt("permissions", async () => {
      await guild.roles.cache.get(change.id)?.setPermissions(grantable(change.permissions), reason);
    });
  }

  const roleExists = (id: string) => id === guild.id || guild.roles.cache.has(id) || recreated.some(({ role }) => role.id === id);
  const overwriteOf = (id: string, type: OverwriteType, allow: string, deny: string): OverwriteResolvable => ({
    id,
    type,
    allow: grantable(allow),
    deny: grantable(deny),
  });
  const positions: { channel: string; position: number }[] = [];

  for (const saved of plan.channels) {
    await attempt("channel", async () => {
      const overwrites = saved.overwrites.flatMap((overwrite) => {
        const id = resolveId(map, overwrite.id);
        return roleExists(id) ? [overwriteOf(id, OverwriteType.Role, overwrite.allow, overwrite.deny)] : [];
      });

      for (const overwrite of await store.memberOverwrites(snapshot.id, saved.id)) {
        if (guild.members.cache.has(overwrite.memberId) && !actors.has(overwrite.memberId)) {
          overwrites.push(overwriteOf(overwrite.memberId, OverwriteType.Member, overwrite.allow, overwrite.deny));
        }
      }

      const parentId = saved.parentId ? resolveId(map, saved.parentId) : null;
      const channel = await createChannel(guild, saved, {
        parent: parentId && guild.channels.cache.has(parentId) ? parentId : null,
        permissionOverwrites: overwrites,
        reason,
      });
      positions.push({ channel: channel.id, position: saved.position });
      totals.channels += 1;
      await remember(saved.id, channel.id);
      await save();
    });
  }

  if (positions.length > 0) {
    await attempt("channel order", async () => {
      await guild.channels.setPositions(positions);
    });
  }

  for (const moved of plan.reparent) {
    await attempt("category", async () => {
      const channel = guild.channels.cache.get(moved.id) as NonThreadGuildBasedChannel | undefined;
      const parentId = resolveId(map, moved.parentId);

      if (channel && guild.channels.cache.has(parentId)) {
        await channel.setParent(parentId, { lockPermissions: false, reason });
      }
    });
  }

  for (const lost of plan.overwrites) {
    await attempt("overwrites", async () => {
      const channel = guild.channels.cache.get(lost.id) as NonThreadGuildBasedChannel | undefined;

      if (!channel) {
        return;
      }

      const kept: OverwriteResolvable[] = [...channel.permissionOverwrites.cache.values()].map((overwrite) => ({
        id: overwrite.id,
        type: overwrite.type,
        allow: overwrite.allow.bitfield,
        deny: overwrite.deny.bitfield,
      }));
      const added = lost.roles.flatMap((overwrite) => {
        const id = resolveId(map, overwrite.roleId);
        return roleExists(id) ? [overwriteOf(id, OverwriteType.Role, overwrite.allow, overwrite.deny)] : [];
      });

      await channel.permissionOverwrites.set([...kept, ...added], reason);
    });
  }

  if (job.parts.bans) {
    for (const item of items.filter((entry) => entry.kind === "member_ban" && entry.memberId)) {
      const memberId = item.memberId!;

      await attempt("unban", async () => {
        await guild.bans.remove(memberId, reason);
        totals.unbanned += 1;
      });
      // The victim did nothing: the sanction recorded when the ban was seen must not stay on their record.
      await sanctionService.discard(guild.id, memberId, "ban", incident?.openedAt ?? job.createdAt).catch((error: unknown) => {
        logger.warn("Anti-nuke could not discard a sanction", { guildId: guild.id, error: errorText(error) });
      });
    }

    await save();
  }

  if (job.parts.server) {
    await restoreServer(guild, snapshot, reason, attempt);
  }

  if (job.parts.roles) {
    await giveRolesBack(guild, job, snapshot, map, actors, store, attempt, save);
  }

  await save({ status: totals.failed > 0 ? "failed" : "done", finishedAt: clock() });

  return totals;
}

type Attempt = (what: string, run: () => Promise<void>) => Promise<void>;

async function removeCreated(guild: Guild, job: RestoreJob, items: readonly NukeItem[], reason: string, attempt: Attempt) {
  for (const item of items) {
    if (item.kind === "channel_create" && job.parts.channels) {
      await attempt("created channel", async () => {
        await guild.channels.cache.get(item.targetId)?.delete(reason);
      });
    } else if (item.kind === "role_create" && job.parts.roles) {
      await attempt("created role", async () => {
        await guild.roles.cache.get(item.targetId)?.delete(reason);
      });
    }
  }
}

async function createChannel(guild: Guild, saved: SnapshotChannel, options: Partial<GuildChannelCreateOptions>) {
  const voice = saved.type === ChannelType.GuildVoice || saved.type === ChannelType.GuildStageVoice;
  const base: GuildChannelCreateOptions = {
    ...options,
    name: saved.name,
    type: saved.type as GuildChannelCreateOptions["type"],
    ...(saved.topic ? { topic: saved.topic } : {}),
    ...(saved.nsfw ? { nsfw: true } : {}),
    ...(saved.rateLimit > 0 ? { rateLimitPerUser: saved.rateLimit } : {}),
    ...(voice && saved.bitrate ? { bitrate: Math.min(saved.bitrate, guild.maximumBitrate) } : {}),
    ...(voice && saved.userLimit ? { userLimit: saved.userLimit } : {}),
  };

  try {
    return await guild.channels.create(base);
  } catch (error) {
    // Announcement, stage and forum channels need a community server: a text channel is better than nothing.
    if (saved.type === ChannelType.GuildText || saved.type === ChannelType.GuildCategory || saved.type === ChannelType.GuildVoice) {
      throw error;
    }

    return guild.channels.create({ ...base, type: voice ? ChannelType.GuildVoice : ChannelType.GuildText });
  }
}

async function restoreServer(guild: Guild, snapshot: Snapshot, reason: string, attempt: Attempt) {
  const saved = snapshot.data.server;

  if (guild.name !== saved.name) {
    await attempt("server name", async () => {
      await guild.setName(saved.name, reason);
    });
  }

  if (guild.icon !== saved.iconHash && (saved.iconHash === null || saved.iconData !== null)) {
    await attempt("server icon", async () => {
      await guild.setIcon(saved.iconData === null ? null : Buffer.from(saved.iconData, "base64"), reason);
    });
  }

  if (guild.verificationLevel !== saved.verificationLevel) {
    await attempt("verification level", async () => {
      await guild.setVerificationLevel(saved.verificationLevel, reason);
    });
  }
}

async function giveRolesBack(
  guild: Guild,
  job: RestoreJob,
  snapshot: Snapshot,
  map: ReadonlyMap<string, string>,
  actors: ReadonlySet<string>,
  store: AntiNukeStore,
  attempt: Attempt,
  save: (patch?: RestorePatch) => Promise<void>,
) {
  const separator = job.cursor?.indexOf(":") ?? -1;
  let after: SnapshotHolder | null =
    job.cursor && separator > 0 ? { roleId: job.cursor.slice(0, separator), memberId: job.cursor.slice(separator + 1) } : null;
  let since = 0;

  for (;;) {
    const page = await store.holders(snapshot.id, after, HOLDER_PAGE);

    for (const holder of page) {
      after = holder;
      const roleId = resolveId(map, holder.roleId);

      // Only recreated roles lost their members; the stopped actors do not get theirs back.
      if (roleId === holder.roleId || actors.has(holder.memberId) || !guild.roles.cache.has(roleId)) {
        continue;
      }

      await attempt("role holder", async () => {
        await guild.members.addRole({ user: holder.memberId, role: roleId, reason: messages.antiNuke.reasons.restore });
      });
      since += 1;

      if (since >= CURSOR_EVERY) {
        since = 0;
        await save({ cursor: `${holder.roleId}:${holder.memberId}` });
      }
    }

    if (page.length < HOLDER_PAGE) {
      return;
    }
  }
}
