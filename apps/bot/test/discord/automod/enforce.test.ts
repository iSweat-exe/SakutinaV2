import { expect, test } from "bun:test";
import { PermissionFlagsBits, PermissionsBitField } from "discord.js";

import { enforceAutomod } from "@/discord/automod/enforce.ts";
import { DEFAULT_AUTOMOD, defaultSettings } from "@/domain/guilds/guild-types.ts";
import { GUILD, ME, createContext } from "../../support/fakes.ts";

type Over = {
  text?: string;
  forwarded?: string;
  mentions?: number;
  replyTo?: string;
  roles?: string[];
  permissions?: bigint;
  moderatable?: boolean;
  bannable?: boolean;
  deleteFails?: boolean;
  timeoutFails?: boolean;
  channelId?: string;
  parentId?: string;
  at?: number;
  editedAt?: number;
};

const INVITES: Record<string, string> = { ailleurs: "un-autre-serveur", "chez-nous": GUILD };

function scene(over: Over = {}) {
  const calls = { deleted: 0, timeouts: [] as number[], bans: 0, dms: 0 };
  const member = {
    id: ME,
    guild: { ownerId: "proprio" },
    joinedTimestamp: Date.now() - 86_400_000 * 400,
    moderatable: over.moderatable ?? true,
    bannable: over.bannable ?? true,
    permissions: new PermissionsBitField(over.permissions ?? 0n),
    roles: { cache: new Map((over.roles ?? []).map((id) => [id, { id }])) },
    timeout: async (ms: number | null) => {
      if (over.timeoutFails) throw new Error("Missing Permissions");
      calls.timeouts.push(ms ?? 0);
    },
    ban: async () => {
      calls.bans += 1;
    },
  };
  const mentioned = Array.from({ length: over.mentions ?? 0 }, (_, i) => [`u${i}`, { id: `u${i}`, bot: false }] as const);
  const message = {
    guildId: GUILD,
    channelId: over.channelId ?? "salon",
    channel: { isThread: () => over.parentId !== undefined, parentId: over.parentId ?? null },
    author: {
      id: ME,
      bot: false,
      createDM: async () => ({
        send: async () => {
          calls.dms += 1;
        },
      }),
    },
    member,
    guild: { name: "Serveur", vanityURLCode: null, channels: { cache: new Map() } },
    client: {
      fetchInvite: async (code: string) => {
        if (!INVITES[code]) throw new Error("Unknown Invite");
        return { guild: { id: INVITES[code] } };
      },
    },
    content: over.text ?? "bonjour",
    messageSnapshots: new Map(over.forwarded ? [["s", { content: over.forwarded }]] : []),
    createdTimestamp: over.at ?? Date.now(),
    editedTimestamp: over.editedAt ?? null,
    mentions: {
      repliedUser: over.replyTo ? { id: over.replyTo } : null,
      users: {
        // `Collection.filter`: all the code needs from the result is its size.
        filter: (keep: (user: { id: string; bot: boolean }) => boolean) => ({ size: mentioned.filter(([, user]) => keep(user)).length }),
      },
    },
    delete: async () => {
      if (over.deleteFails) throw new Error("Missing Permissions");
      calls.deleted += 1;
    },
  };

  return { message: message as never, calls };
}

function setup(automod: Partial<typeof DEFAULT_AUTOMOD>) {
  const { context, guildStore, sanctionStore, auditLog, automodStore, warningStore } = createContext();
  guildStore.settings.set(GUILD, { ...defaultSettings(GUILD), automod: { ...DEFAULT_AUTOMOD, muteMinutes: 15, ...automod } });

  return { context, guildStore, sanctionStore, auditLog, automodStore, warningStore };
}

const actions = async (auditLog: ReturnType<typeof createContext>["auditLog"]) =>
  (await auditLog.listForGuild(GUILD, 40)).map((event) => `${event.action}:${event.metadata.rule}:${event.metadata.result}`);

/** A ladder whose first offence mutes, to look at mutes alone. */
const muteFirst = [{ at: 1, action: "mute", minutes: 15 }] as const;

test("tout éteint : le message passe, rien n'est journalisé", async () => {
  const { context, auditLog } = setup({});
  const { message, calls } = scene({ text: "arnaque", mentions: 9 });

  await enforceAutomod(context, message);

  expect(calls.deleted).toBe(0);
  expect(await actions(auditLog)).toEqual([]);
});

test("mentions en masse : message supprimé, auteur réduit au silence, sanction enregistrée au nom de Sakutina, journal, message privé", async () => {
  const { context, auditLog, sanctionStore } = setup({ mentions: true, ladder: muteFirst });
  const { message, calls } = scene({ mentions: 6 });

  await enforceAutomod(context, message);

  expect(calls.deleted).toBe(1);
  expect(calls.timeouts).toEqual([15 * 60_000]);
  expect(calls.dms).toBe(1);
  expect(sanctionStore.sanctions).toHaveLength(1);
  expect(sanctionStore.sanctions[0]).toMatchObject({ kind: "mute", moderatorId: "sakutina", memberId: ME });
  expect((await actions(auditLog)).sort()).toEqual(["automod.delete:mentions:ok", "automod.timeout:mentions:ok"]);
});

test("mot interdit : suppression seule, aucun mute", async () => {
  const { context, auditLog, sanctionStore } = setup({ words: true, bannedWords: ["arnaque"] });
  const { message, calls } = scene({ text: "quelle arnaque" });

  await enforceAutomod(context, message);

  expect(calls.deleted).toBe(1);
  expect(calls.timeouts).toEqual([]);
  expect(sanctionStore.sanctions).toHaveLength(0);
  expect(await actions(auditLog)).toEqual(["automod.delete:words:ok"]);
});

test("les modérateurs, les administrateurs et ceux qui gèrent les messages ne sont jamais touchés", async () => {
  for (const over of [
    { permissions: PermissionFlagsBits.ModerateMembers },
    { permissions: PermissionFlagsBits.Administrator },
    { permissions: PermissionFlagsBits.ManageMessages },
  ]) {
    const { context } = setup({ words: true, bannedWords: ["arnaque"] });
    const { message, calls } = scene({ text: "arnaque", ...over });

    await enforceAutomod(context, message);
    expect(calls.deleted).toBe(0);
  }
});

test("un rôle de modérateur déclaré dans les réglages du serveur exempte aussi", async () => {
  const { context, guildStore } = setup({ words: true, bannedWords: ["arnaque"] });
  guildStore.settings.set(GUILD, { ...guildStore.settings.get(GUILD)!, moderatorRoleIds: ["role-modo"] });
  const { message, calls } = scene({ text: "arnaque", roles: ["role-modo"] });

  await enforceAutomod(context, message);

  expect(calls.deleted).toBe(0);
});

test("échecs de Discord : journalisés comme tels, sans sanction enregistrée ni plantage", async () => {
  const noDelete = setup({ mentions: true, ladder: muteFirst });
  const first = scene({ mentions: 6, deleteFails: true });
  await enforceAutomod(noDelete.context, first.message);
  expect((await actions(noDelete.auditLog)).sort()).toEqual(["automod.delete:mentions:failed", "automod.timeout:mentions:ok"]);

  const noTimeout = setup({ mentions: true, ladder: muteFirst });
  const second = scene({ mentions: 6, timeoutFails: true });
  await enforceAutomod(noTimeout.context, second.message);
  expect(noTimeout.sanctionStore.sanctions).toHaveLength(0);
  expect((await actions(noTimeout.auditLog)).sort()).toEqual(["automod.delete:mentions:ok", "automod.timeout:mentions:failed"]);

  const notModeratable = setup({ mentions: true, ladder: muteFirst });
  const third = scene({ mentions: 6, moderatable: false });
  await enforceAutomod(notModeratable.context, third.message);
  expect(third.calls.timeouts).toEqual([]);
  expect(third.calls.deleted).toBe(1);
});

const later = (seconds: number) => Date.now() + seconds * 1000;

test("échelle par défaut : avertir, puis mute à la 3e et 24 h à la 5e, sans jamais bannir", async () => {
  const { context, automodStore, warningStore } = setup({ mentions: true });
  const timeouts: number[] = [];
  let bans = 0;

  for (let offence = 1; offence <= 8; offence++) {
    const { message, calls } = scene({ mentions: 6, at: later(offence) });
    await enforceAutomod(context, message);
    timeouts.push(...calls.timeouts);
    bans += calls.bans;
  }

  expect(automodStore.offences.map((offence) => offence.outcome)).toEqual([
    "warned",
    "warned",
    "muted",
    "muted",
    "muted",
    "muted",
    "muted",
    "muted",
  ]);
  expect(timeouts.slice(0, 3)).toEqual([15 * 60_000, 15 * 60_000, 24 * 3_600_000]);
  expect(await warningStore.count(GUILD, ME)).toBe(2);
  expect(bans).toBe(0);
});

test("une étape de bannissement ajoutée par le serveur : bannissement temporaire enregistré, avec son échéance", async () => {
  const { context, sanctionStore, auditLog } = setup({ mentions: true, ladder: [{ at: 1, action: "ban", minutes: 1440 }] });
  const { message, calls } = scene({ mentions: 6 });

  await enforceAutomod(context, message);

  expect(calls.bans).toBe(1);
  expect(sanctionStore.sanctions[0]).toMatchObject({ kind: "ban", moderatorId: "sakutina" });
  expect(sanctionStore.sanctions[0]!.endsAt).toBeInstanceOf(Date);
  expect(await actions(auditLog)).toContain("moderation.ban:mentions:ok");
});

test("messages simultanés d'une même rafale : une seule sanction", async () => {
  const { context, automodStore } = setup({ spam: true, ladder: muteFirst });
  const burst = Array.from({ length: 9 }, (_, i) => scene({ text: `message ${i}`, at: Date.now() - 1000 + i }));

  await Promise.all(burst.map(({ message }) => enforceAutomod(context, message)));

  expect(burst.flatMap(({ calls }) => calls.timeouts)).toHaveLength(1);
  expect(automodStore.offences).toHaveLength(1);
});

test("un message écrit avant la sanction est supprimé sans compter à nouveau", async () => {
  const { context, automodStore } = setup({ mentions: true, ladder: muteFirst });
  const first = scene({ mentions: 6 });
  const second = scene({ mentions: 6, at: Date.now() - 500 });

  await enforceAutomod(context, first.message);
  await enforceAutomod(context, second.message);

  expect(second.calls.deleted).toBe(1);
  expect(second.calls.timeouts).toEqual([]);
  expect(automodStore.offences.map((offence) => offence.ladder)).toEqual([true, false]);
});

test("la mention d'une réponse ne compte pas, sauf si elle est aussi écrite", async () => {
  const settings = { mentions: true, rules: { ...DEFAULT_AUTOMOD.rules, mentions: { ...DEFAULT_AUTOMOD.rules.mentions, threshold: 2 } } };
  const reply = scene({ mentions: 3, replyTo: "u0" });
  const written = scene({ mentions: 3, replyTo: "u0", text: "<@u0> coucou" });

  expect(await enforceAutomod(setup(settings).context, reply.message)).toBe(false);
  expect(await enforceAutomod(setup(settings).context, written.message)).toBe(true);
});

test("un message transféré est lu comme un message écrit ; une invitation du serveur passe, une autre non", async () => {
  const words = setup({ words: true, bannedWords: ["arnaque"] });
  const forwarded = scene({ text: "", forwarded: "une arnaque" });
  await enforceAutomod(words.context, forwarded.message);
  expect(forwarded.calls.deleted).toBe(1);

  const { context } = setup({ invites: true });
  expect(await enforceAutomod(context, scene({ text: "discord.gg/chez-nous" }).message)).toBe(false);
  expect(await enforceAutomod(context, scene({ text: "discord.gg/ailleurs" }).message)).toBe(true);
  expect(await enforceAutomod(context, scene({ text: "discord.gg/inconnu" }).message)).toBe(true);
});

const filter = {
  id: 1,
  guildId: GUILD,
  name: "Nitro",
  pattern: "free\\s*nitro",
  channelMode: "except",
  channelIds: ["libre"],
  roleMode: "all",
  roleIds: [],
  action: "delete",
  enabled: true,
  error: null,
} as const;

test("un filtre personnalisé agit seul, sans aucune règle activée, dans sa portée uniquement", async () => {
  const { context, automodStore, auditLog } = setup({});
  automodStore.filters.push(filter);
  const caught = scene({ text: "FREE  Nitro ici" });
  const excluded = scene({ text: "free nitro", channelId: "fil", parentId: "libre" });

  expect(await enforceAutomod(context, caught.message)).toBe(true);
  expect(await enforceAutomod(context, excluded.message)).toBe(false);
  expect(automodStore.offences[0]).toMatchObject({ rule: "filter", filterId: 1, outcome: "deleted", ladder: false });
  expect((await auditLog.listForGuild(GUILD, 5))[0]!.metadata).toMatchObject({ rule: "filter", filter: "Nitro" });
});

test("un motif qui ne compile pas est signalé au panneau, sans arrêter les autres", async () => {
  const { context, automodStore } = setup({});
  automodStore.filters.push({ ...filter, id: 2, pattern: "(" }, filter);

  expect(await enforceAutomod(context, scene({ text: "free nitro" }).message)).toBe(true);
  expect(automodStore.filters[0]!.error).toBeString();
  expect(automodStore.filters[1]!.error).toBeNull();
});

test("les messages examinés sont comptés en mémoire puis écrits en une fois", async () => {
  const { context, automodStore } = setup({ words: true, bannedWords: ["arnaque"] });

  await enforceAutomod(context, scene({}).message);
  await enforceAutomod(context, scene({}).message);
  expect(automodStore.checked.size).toBe(0);
  await context.automodService.flush();
  expect([...automodStore.checked.values()]).toEqual([2]);
});

test("un ancien message modifié après une sanction compte comme une nouvelle infraction, sans compter comme message examiné", async () => {
  const words = { ...DEFAULT_AUTOMOD.rules.words, action: "ladder" as const };
  const settings = { words: true, bannedWords: ["arnaque"], ladder: muteFirst, rules: { ...DEFAULT_AUTOMOD.rules, words } };
  const { context, automodStore } = setup(settings);

  await enforceAutomod(context, scene({ text: "arnaque" }).message);
  const edited = scene({ text: "arnaque", at: Date.now() - 3_600_000, editedAt: Date.now() + 1_000 });
  await enforceAutomod(context, edited.message, { edited: true });

  expect(automodStore.offences.map((offence) => offence.ladder)).toEqual([true, true]);
  await context.automodService.flush();
  expect([...automodStore.checked.values()]).toEqual([1]);
});
