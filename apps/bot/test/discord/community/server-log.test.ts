import { ChannelType, PermissionFlagsBits } from "discord.js";
import { expect, test } from "bun:test";

import {
  logChannelCreate,
  logChannelDelete,
  logChannelUpdate,
  logEmojiCreate,
  logEmojiDelete,
  logEmojiUpdate,
  logMemberJoin,
  logMemberLeave,
  logMemberRoles,
  logRoleCreate,
  logRoleDelete,
  logRoleUpdate,
  logVoice,
} from "@/discord/community/server-log.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { DEFAULT_COMMUNITY_SETTINGS, type LogEvent, type MessageLogSettings } from "@/domain/community/community-types.ts";
import { GUILD, createContext, type Sent } from "../../support/fakes.ts";
import { textOf } from "../../support/panel-text.ts";

const text = messages.serverLog;
const LOG = "journal";
const OPEN: MessageLogSettings = { ...DEFAULT_COMMUNITY_SETTINGS.messageLog, enabled: true, channelId: LOG };
const only = (...events: LogEvent[]): MessageLogSettings => ({ ...OPEN, events });
const without = (...removed: LogEvent[]): MessageLogSettings => ({
  ...OPEN,
  events: OPEN.events.filter((event) => !removed.includes(event)),
});

/** Un serveur dont le salon du journal garde ce qu'on lui envoie dans `posted`. */
function world(settings: MessageLogSettings | null = OPEN) {
  const { context, communityStore, communityService } = createContext();
  const posted: Sent[] = [];
  const channel = { isSendable: () => true, send: async (payload: Sent) => void posted.push(payload) };
  const client = { guilds: { cache: new Map([[GUILD, { channels: { cache: new Map([[LOG, channel]]) } }]]) } };
  const guild = { id: GUILD, memberCount: 42, client };

  if (settings) {
    communityStore.configured.set(GUILD, { ...DEFAULT_COMMUNITY_SETTINGS, messageLog: settings });
  }

  const user = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    username: `user-${id}`,
    bot: false,
    createdAt: new Date("2024-05-01T00:00:00Z"),
    displayAvatarURL: () => `https://cdn.test/${id}.png`,
    ...overrides,
  });
  const roleSet = (...ids: string[]) => {
    const cache = new Map(ids.map((roleId) => [roleId, { id: roleId, position: 1 }]));

    return Object.assign(cache, {
      filter: (keep: (role: { id: string }) => boolean) => new Map([...cache].filter(([, role]) => keep(role))),
    });
  };
  const member = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    guild,
    user: user(id),
    joinedTimestamp: Date.parse("2025-01-01T00:00:00Z"),
    roles: { cache: roleSet() },
    ...overrides,
  });
  const role = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    guild,
    name: "Membres",
    color: 0xff0000,
    hexColor: "#ff0000",
    hoist: false,
    mentionable: false,
    permissions: { bitfield: 0n },
    ...overrides,
  });
  const channelOf = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    guild,
    name: "general",
    type: ChannelType.GuildText,
    parentId: null,
    parent: null,
    permissionOverwrites: { cache: new Map() },
    ...overrides,
  });

  return { context: context as HandlerContext, communityService, posted, member, role, channelOf, user, guild, roleSet };
}

const run = <T extends unknown[]>(fn: (context: HandlerContext, ...args: T) => Promise<void>, context: HandlerContext, ...args: T) =>
  fn(context, ...args);
const asAny = (value: unknown) => value as never;

test("journal fermé, ou sans salon : rien n'est publié", async () => {
  const closed = world(null);
  await logMemberJoin(closed.context, asAny(closed.member("aiko")));

  const noChannel = world({ ...OPEN, channelId: null });
  await logMemberJoin(noChannel.context, asAny(noChannel.member("aiko")));

  expect(closed.posted).toEqual([]);
  expect(noChannel.posted).toEqual([]);
});

test("chaque événement se choisit seul : décoché il n'est pas publié, les autres le sont", async () => {
  const { context, posted, member, role } = world(without("member_join"));

  await logMemberJoin(context, asAny(member("aiko")));
  expect(posted).toEqual([]);

  await logMemberLeave(context, asAny(member("aiko")));
  await logRoleCreate(context, asAny(role("r1")));
  expect(posted).toHaveLength(2);
});

test("un seul événement coché : rien d'autre n'est publié, même dans sa famille", async () => {
  const { context, posted, member, role, guild } = world(only("voice_move"));
  const state = (channelId: string | null) => ({ channelId, member: member("aiko"), guild });

  await logVoice(context, asAny(state(null)), asAny(state("v1")));
  await logVoice(context, asAny(state("v1")), asAny(state(null)));
  await logRoleCreate(context, asAny(role("r1")));
  expect(posted).toEqual([]);

  await logVoice(context, asAny(state("v1")), asAny(state("v2")));
  expect(posted).toHaveLength(1);
  expect(textOf(posted[0])).toContain(text.voiceMoved);
});

test("rôle donné et rôle retiré à un membre se choisissent séparément", async () => {
  const { context, posted, member, roleSet } = world(only("member_role_add"));

  await logMemberRoles(
    context,
    asAny(member("aiko", { roles: { cache: roleSet("r1") } })),
    asAny(member("aiko", { roles: { cache: roleSet("r2") } })),
  );

  expect(posted).toHaveLength(1);
  expect(textOf(posted[0])).toContain(text.roleGiven);
});

test("aucun événement coché : le journal reste muet même ouvert", async () => {
  const { context, posted, member } = world(only());

  await logMemberJoin(context, asAny(member("aiko")));
  expect(posted).toEqual([]);
});

test("membre arrivé : mention, compte créé, nombre de membres et identifiant", async () => {
  const { context, posted, member } = world();

  await logMemberJoin(context, asAny(member("aiko")));

  const sent = textOf(posted[0]);
  expect(sent).toContain(text.memberJoined);
  expect(sent).toContain("<@aiko>");
  expect(sent).toContain("user-aiko");
  expect(sent).toContain(text.accountCreated.toUpperCase());
  expect(sent).toContain("42");
  expect(sent).toContain("`aiko`");
  expect((posted[0] as { allowedMentions?: unknown }).allowedMentions).toEqual({ parse: [] });
});

test("membre parti : ses rôles quand on les connaît, une fiche partielle reste annoncée", async () => {
  const { context, posted, member } = world();
  const withRoles = member("aiko", {
    roles: {
      cache: new Map([
        ["r1", { id: "r1", position: 2 }],
        [GUILD, { id: GUILD, position: 0 }],
      ]),
    },
  });

  await logMemberLeave(context, asAny(withRoles));
  expect(textOf(posted[0])).toContain(text.memberLeft);
  expect(textOf(posted[0])).toContain("<@&r1>");
  expect(textOf(posted[0])).not.toContain(`<@&${GUILD}>`);

  await logMemberLeave(
    context,
    asAny({ id: "zed", guild: withRoles.guild, user: undefined, joinedTimestamp: null, roles: { cache: new Map() } }),
  );
  expect(posted).toHaveLength(2);
  expect(textOf(posted[1])).toContain("<@zed>");
});

test("vocal : connexion, déconnexion et changement de salon ; micro coupé et bots ignorés", async () => {
  const { context, posted, member, guild } = world();
  const state = (channelId: string | null, who = member("aiko")) => ({ channelId, member: who, guild });

  await logVoice(context, asAny(state(null)), asAny(state("v1")));
  await logVoice(context, asAny(state("v1")), asAny(state(null)));
  await logVoice(context, asAny(state("v1")), asAny(state("v2")));
  // Même salon (micro, sourdine, partage d'écran) et bots : rien.
  await logVoice(context, asAny(state("v1")), asAny(state("v1")));
  await logVoice(
    context,
    asAny(state(null)),
    asAny({ ...state("v1"), member: member("bip", { user: { id: "bip", bot: true, displayAvatarURL: () => "" } }) }),
  );

  expect(posted).toHaveLength(3);
  expect(textOf(posted[0])).toContain(text.voiceJoinedLine("<@aiko>", "<#v1>"));
  expect(textOf(posted[1])).toContain(text.voiceLeftLine("<@aiko>", "<#v1>"));
  expect(textOf(posted[2])).toContain(text.voiceMovedLine("<@aiko>", "<#v1>", "<#v2>"));
});

test("rôle créé, supprimé, modifié (nom, couleur, permissions) ; un simple déplacement n'est pas publié", async () => {
  const { context, posted, role } = world();
  const { AddReactions, ManageRoles } = PermissionFlagsBits;

  await logRoleCreate(context, asAny(role("r1")));
  await logRoleDelete(context, asAny(role("r1")));
  expect(textOf(posted[0])).toContain(text.roleCreated);
  expect(textOf(posted[0])).toContain("#ff0000");
  expect(textOf(posted[1])).toContain(text.roleDeleted);

  await logRoleUpdate(context, asAny(role("r1", { position: 1 })), asAny(role("r1", { position: 5 })));
  expect(posted).toHaveLength(2);

  await logRoleUpdate(
    context,
    asAny(role("r1", { permissions: { bitfield: ManageRoles } })),
    asAny(role("r1", { name: "Staff", color: 0, hexColor: "#000000", hoist: true, permissions: { bitfield: AddReactions } })),
  );
  const sent = textOf(posted[2]);
  expect(sent).toContain(text.roleUpdated);
  expect(sent).toContain("Membres → Staff");
  expect(sent).toContain(`#ff0000 → ${text.noColor}`);
  expect(sent).toContain(`${text.no} → ${text.yes}`);
  expect(sent).toContain("Ajouter des réactions");
  expect(sent).toContain("Gérer les rôles");
});

test("rôle donné ou retiré à un membre : une publication par sens", async () => {
  const { context, posted, member, roleSet } = world();

  await logMemberRoles(
    context,
    asAny(member("aiko", { roles: { cache: roleSet("r1", "r2") } })),
    asAny(member("aiko", { roles: { cache: roleSet("r2", "r3") } })),
  );

  expect(posted).toHaveLength(2);
  expect(textOf(posted[0])).toContain(text.roleGiven);
  expect(textOf(posted[0])).toContain("<@&r3>");
  expect(textOf(posted[1])).toContain(text.roleTaken);
  expect(textOf(posted[1])).toContain("<@&r1>");
});

test("salon créé et supprimé : type, catégorie, identifiant", async () => {
  const { context, posted, channelOf } = world();
  const voice = channelOf("v1", { type: ChannelType.GuildVoice, name: "Lobby", parent: { name: "Vocal" } });

  await logChannelCreate(context, asAny(voice));
  await logChannelDelete(context, asAny(voice));

  expect(textOf(posted[0])).toContain(text.channelCreated);
  expect(textOf(posted[0])).toContain("<#v1>");
  expect(textOf(posted[0])).toContain(text.channelTypes.voice);
  expect(textOf(posted[0])).toContain("Vocal");
  expect(textOf(posted[1])).toContain(text.channelDeleted);
  expect(textOf(posted[1])).toContain("Lobby");
});

test("vocal temporaire : sa suppression n'est pas annoncée", async () => {
  const { context, posted, channelOf, communityService } = world();

  await communityService.registerTempVoice(GUILD, "temp", "aiko");
  await logChannelDelete(context, asAny(channelOf("temp", { type: ChannelType.GuildVoice })));
  expect(posted).toEqual([]);

  // Un salon textuel du même identifiant reste annoncé, comme un vocal ordinaire.
  await logChannelDelete(context, asAny(channelOf("autre", { type: ChannelType.GuildVoice })));
  expect(posted).toHaveLength(1);
});

test("salon modifié : nom, sujet, mode lent, permissions ; un déplacement seul n'est pas publié", async () => {
  const { context, posted, channelOf } = world();
  const { AddReactions } = PermissionFlagsBits;

  await logChannelUpdate(context, asAny(channelOf("c1", { position: 1 })), asAny(channelOf("c1", { position: 4 })));
  expect(posted).toEqual([]);

  const overwrite = { id: "membre-role", type: 0, allow: { bitfield: AddReactions }, deny: { bitfield: 0n } };

  await logChannelUpdate(
    context,
    asAny(channelOf("c1", { topic: "ancien", rateLimitPerUser: 0 })),
    asAny(
      channelOf("c1", {
        name: "annonces",
        topic: "nouveau",
        rateLimitPerUser: 10,
        permissionOverwrites: { cache: new Map([["membre-role", overwrite]]) },
      }),
    ),
  );

  const sent = textOf(posted[0]);
  expect(sent).toContain(text.channelUpdated);
  expect(sent).toContain("general → annonces");
  expect(sent).toContain("ancien");
  expect(sent).toContain("→ nouveau");
  expect(sent).toContain(`${text.slowmodeValue(0)} → ${text.slowmodeValue(10)}`);
  expect(sent).toContain("<@&membre-role>");
  expect(sent).toContain(`Ajouter des réactions : ${text.neutral} → ${text.allowed}`);
});

test("emoji ajouté, renommé, supprimé", async () => {
  const { context, posted, guild } = world();
  const emoji = (name: string) => ({
    id: "e1",
    name,
    animated: false,
    guild,
    imageURL: () => "https://cdn.test/e1.png",
    toString: () => `<:${name}:e1>`,
  });

  await logEmojiCreate(context, asAny(emoji("kawaii")));
  await logEmojiUpdate(context, asAny(emoji("kawaii")), asAny(emoji("kawaii")));
  await logEmojiUpdate(context, asAny(emoji("kawaii")), asAny(emoji("cute")));
  await logEmojiDelete(context, asAny(emoji("cute")));

  expect(posted).toHaveLength(3);
  expect(textOf(posted[0])).toContain(text.emojiCreated);
  expect(textOf(posted[0])).toContain(":kawaii:");
  expect(textOf(posted[1])).toContain(":kawaii: → :cute:");
  expect(textOf(posted[2])).toContain(text.emojiDeleted);
});

test("un salon de journal indisponible ou un message refusé ne fait jamais échouer l'événement", async () => {
  const { context, member, guild } = world();
  const broken = { ...guild, client: { guilds: { cache: new Map() } } };

  await expect(run(logMemberJoin, context, asAny(member("aiko", { guild: broken })))).resolves.toBeUndefined();
  // Réglages illisibles : l'erreur est notée, pas relancée.
  await expect(
    logVoice(
      { communityService: { settings: async () => Promise.reject(new Error("db down")) } } as never,
      asAny({ channelId: null, member: member("a"), guild }),
      asAny({ channelId: "v1", member: member("a"), guild }),
    ),
  ).resolves.toBeUndefined();
});
