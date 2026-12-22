import {
  AuditLogEvent,
  ChannelType,
  OverwriteType,
  PermissionFlagsBits,
  type Client,
  type Guild,
  type GuildAuditLogsEntry,
} from "discord.js";

import { MemoryAntiNukeStore } from "@/database/in-memory/memory-anti-nuke-store.ts";
import { MemoryAuditLog } from "@/database/in-memory/memory-audit-log.ts";
import { MemorySanctionStore } from "@/database/in-memory/memory-sanction-store.ts";
import { MemoryVerificationStore } from "@/database/in-memory/memory-verification-store.ts";
import { createAntiNukeGuard } from "@/discord/anti-nuke/guard.ts";
import { AntiNukeService } from "@/domain/anti-nuke/anti-nuke-service.ts";
import { DEFAULT_ANTI_NUKE, type AntiNukeSettings } from "@/domain/anti-nuke/anti-nuke-types.ts";
import { SanctionService } from "@/domain/moderation/sanction-service.ts";
import { VerificationService } from "@/domain/verification/verification-service.ts";

type Bits = Readonly<{ bitfield: bigint; has: (flag: bigint) => boolean }>;
type Raw = { id: string; type?: OverwriteType; allow: bigint; deny: bigint };
type FakeOverwrite = { id: string; type: OverwriteType; allow: Bits; deny: Bits };
type FakeRole = {
  id: string;
  name: string;
  color: number;
  permissions: Bits;
  position: number;
  hoist: boolean;
  mentionable: boolean;
  managed: boolean;
  editable: boolean;
  tags: { botId: string } | null;
  setPermissions: (value: bigint) => Promise<void>;
  delete: () => Promise<void>;
};
type FakeChannel = {
  id: string;
  name: string;
  type: ChannelType;
  parentId: string | null;
  rawPosition: number;
  topic: string | null;
  permissionOverwrites: { cache: Map<string, FakeOverwrite>; set: (list: Raw[]) => Promise<void> };
  setParent: (parentId: string) => Promise<void>;
  delete: () => Promise<void>;
};

export const GUILD_ID = "100000";
export const OWNER_ID = "200000";
export const BOT_ID = "300000";
export const ROGUE_ID = "400000";

const bits = (value: bigint) => ({ bitfield: value, has: (flag: bigint) => (value & flag) === flag });

/** Un serveur en mémoire : rôles, salons, membres et bannissements, modifiés comme Discord le ferait. */
export function fakeGuild() {
  let next = 0;
  const id = () => `9${String((next += 1)).padStart(5, "0")}`;
  const dms: unknown[] = [];
  const webhooks = new Set<string>();
  const banned = new Set<string>();
  const roleCache = new Map<string, FakeRole>();
  const channelCache = new Map<string, FakeChannel>();
  const memberCache = new Map<string, ReturnType<typeof addMember>>();

  function addRole(
    name: string,
    options: { id?: string; position?: number; permissions?: bigint; managed?: boolean; botId?: string } = {},
  ): FakeRole {
    const role: FakeRole = {
      id: options.id ?? id(),
      name,
      color: 0,
      permissions: bits(options.permissions ?? 0n),
      position: options.position ?? roleCache.size,
      hoist: false,
      mentionable: false,
      managed: options.managed ?? false,
      editable: true,
      tags: options.botId ? { botId: options.botId } : null,
      setPermissions: async (value: bigint) => {
        role.permissions = bits(value);
      },
      delete: async () => {
        roleCache.delete(role.id);

        for (const member of memberCache.values()) {
          member.roles.cache.delete(role.id);
        }

        for (const channel of channelCache.values()) {
          channel.permissionOverwrites.cache.delete(role.id);
        }
      },
    };
    roleCache.set(role.id, role);

    return role;
  }

  const overwrite = (raw: Raw) => ({ id: raw.id, type: raw.type ?? OverwriteType.Role, allow: bits(raw.allow), deny: bits(raw.deny) });

  function addChannel(
    name: string,
    options: { type?: ChannelType; parentId?: string | null; position?: number; overwrites?: Raw[] } = {},
  ): FakeChannel {
    const channel: FakeChannel = {
      id: id(),
      name,
      type: options.type ?? ChannelType.GuildText,
      parentId: options.parentId ?? null,
      rawPosition: options.position ?? channelCache.size,
      topic: null,
      permissionOverwrites: {
        cache: new Map((options.overwrites ?? []).map((raw) => [raw.id, overwrite(raw)])),
        set: async (list: Raw[]) => {
          channel.permissionOverwrites.cache = new Map(list.map((raw) => [raw.id, overwrite(raw)]));
        },
      },
      setParent: async (parentId: string) => {
        channel.parentId = parentId;
      },
      delete: async () => {
        channelCache.delete(channel.id);

        for (const other of channelCache.values()) {
          if (other.parentId === channel.id) {
            other.parentId = null;
          }
        }
      },
    };
    channelCache.set(channel.id, channel);

    return channel;
  }

  function addMember(memberId: string, options: { bot?: boolean; roles?: FakeRole[] } = {}) {
    const cache = new Map((options.roles ?? []).map((role) => [role.id, role]));
    const member = {
      id: memberId,
      displayName: `name-${memberId}`,
      user: { id: memberId, bot: options.bot ?? false, username: `user-${memberId}` },
      kicked: false,
      get permissions() {
        return bits([...cache.values()].reduce((all, role) => all | role.permissions.bitfield, 0n));
      },
      get bannable() {
        return member.roles.highest.position < me.roles.highest.position;
      },
      get kickable() {
        return member.roles.highest.position < me.roles.highest.position;
      },
      roles: {
        cache,
        get highest() {
          return [...cache.values()].reduce((top, role) => (role.position > top.position ? role : top), { position: 0 });
        },
        remove: async (roles: FakeRole[]) => {
          for (const role of roles) {
            cache.delete(role.id);
          }
        },
      },
      kick: async () => {
        member.kicked = true;
        memberCache.delete(memberId);
      },
    };
    memberCache.set(memberId, member);

    return member;
  }

  addRole("@everyone", { id: GUILD_ID, position: 0 });
  const botRole = addRole("Sakutina", { position: 50, permissions: PermissionFlagsBits.Administrator, managed: true, botId: BOT_ID });
  const me = addMember(BOT_ID, { bot: true, roles: [botRole] });
  addMember(OWNER_ID);

  const guild = {
    id: GUILD_ID,
    name: "Serveur",
    ownerId: OWNER_ID,
    icon: null as string | null,
    verificationLevel: 1,
    maximumBitrate: 96_000,
    iconURL: () => null,
    get memberCount() {
      return memberCache.size;
    },
    setName: async (name: string) => {
      guild.name = name;
    },
    setIcon: async () => undefined,
    setVerificationLevel: async (level: number) => {
      guild.verificationLevel = level;
    },
    roles: {
      cache: roleCache,
      create: async (options: { name: string; permissions: bigint }) => addRole(options.name, { permissions: options.permissions }),
      setPositions: async (list: { role: string; position: number }[]) => {
        for (const { role, position } of list) {
          const found = roleCache.get(role);
          if (found) found.position = position;
        }
      },
    },
    channels: {
      cache: channelCache,
      create: async (options: { name: string; type: ChannelType; parent?: string | null; permissionOverwrites?: Raw[] }) =>
        addChannel(options.name, { type: options.type, parentId: options.parent ?? null, overwrites: options.permissionOverwrites ?? [] }),
      setPositions: async (list: { channel: string; position: number }[]) => {
        for (const { channel, position } of list) {
          const found = channelCache.get(channel);
          if (found) found.rawPosition = position;
        }
      },
    },
    members: {
      cache: memberCache,
      me,
      fetch: async (memberId?: string) => {
        if (memberId === undefined) return memberCache;
        const found = memberCache.get(memberId);
        if (!found) throw Object.assign(new Error("Unknown Member"), { code: 10_007 });
        return found;
      },
      ban: async (memberId: string) => {
        banned.add(memberId);
        memberCache.delete(memberId);
      },
      addRole: async ({ user, role }: { user: string; role: string }) => {
        const found = roleCache.get(role);
        const member = memberCache.get(user);
        if (member && found) member.roles.cache.set(role, found);
      },
      removeRole: async ({ user, role }: { user: string; role: string }) => {
        memberCache.get(user)?.roles.cache.delete(role);
      },
    },
    bans: {
      remove: async (memberId: string) => {
        banned.delete(memberId);
      },
    },
    client: {} as unknown,
  };
  const client = {
    user: { id: BOT_ID },
    guilds: { cache: new Map([[GUILD_ID, guild]]) },
    users: {
      fetch: async (userId: string) => ({
        id: userId,
        bot: false,
        username: `user-${userId}`,
        createDM: async () => ({
          send: async (message: unknown) => {
            dms.push(message);
            return {};
          },
        }),
      }),
    },
    fetchWebhook: async (webhookId: string) => ({
      delete: async () => {
        webhooks.delete(webhookId);
      },
    }),
  };
  guild.client = client;

  return { guild, client, addRole, addChannel, addMember, botRole, banned, webhooks, dms };
}

export type Scene = Awaited<ReturnType<typeof scene>>;

/** Un serveur protégé, son garde et des stockages en mémoire ; l'horloge avance à la demande. */
export async function scene(settings: Partial<AntiNukeSettings> = {}) {
  const discord = fakeGuild();
  const store = new MemoryAntiNukeStore();
  const sanctions = new MemorySanctionStore();
  const verification = new MemoryVerificationStore();
  const auditLog = new MemoryAuditLog();
  const posted: unknown[] = [];
  let now = new Date("2026-03-01T12:00:00Z").getTime();
  const clock = () => new Date(now);
  const sanctionService = new SanctionService(sanctions, clock);
  const verificationService = new VerificationService(verification, "salt", clock);
  const service = new AntiNukeService(store, clock);
  await store.saveSettings(GUILD_ID, { ...DEFAULT_ANTI_NUKE, enabled: true, ...settings });
  const guard = createAntiNukeGuard({
    client: discord.client as unknown as Client,
    service,
    sanctionService,
    verificationService,
    auditLog,
    post: async (_guildId, panel) => {
      posted.push(panel);
      return true;
    },
    clock,
  });
  const guild = discord.guild as unknown as Guild;
  let entries = 0;
  const audit = (executorId: string, action: AuditLogEvent, targetId: string, changes: unknown[] = []) =>
    guard.onAuditEntry(guild, {
      id: `entry-${(entries += 1)}`,
      executorId,
      action,
      targetId,
      changes,
      extra: null,
      createdTimestamp: now,
    } as unknown as GuildAuditLogsEntry);

  return {
    ...discord,
    discord: guild,
    store,
    guard,
    service,
    sanctionService,
    verification,
    auditLog,
    posted,
    audit,
    clock,
    advance: (ms: number) => {
      now += ms;
    },
    /** Un passage de la tâche de fond ; les restaurations, lancées sans être attendues, ont le temps de finir. */
    tick: async () => {
      await guard.tick();
      await new Promise((resolve) => setTimeout(resolve, 20));
    },
  };
}
