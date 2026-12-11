import { Collection } from "discord.js";
import { expect, test } from "bun:test";

import { handleTempVoice, sweepTempVoice } from "@/discord/community/temp-voice.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { DEFAULT_COMMUNITY_SETTINGS } from "@/domain/community/community-types.ts";
import { GUILD, createContext } from "../../support/fakes.ts";

const HUB = "hub";

type Person = { id: string; bot: boolean };

/** Un vocal : `humans` y sont présents ; `deleted` dit s'il a été supprimé. */
function voiceChannel(id: string, people: Person[] = []) {
  const state = { deleted: false };
  const channel = {
    id,
    parentId: "categorie",
    bitrate: 64_000,
    isVoiceBased: () => true,
    members: new Collection(people.map((person) => [person.id, { user: { bot: person.bot } }])),
    delete: async () => {
      state.deleted = true;
    },
  };

  return { channel, state };
}

/** Un serveur où le bot peut (ou non) gérer les salons ; garde les salons créés et les déplacements. */
function server(options: { canManage?: boolean; moveFails?: boolean } = {}) {
  const created: { name: string; userLimit: number; parent: string; overwrites: unknown }[] = [];
  const moves: string[] = [];
  const channels = new Map<string, ReturnType<typeof voiceChannel>["channel"]>();
  const guild = {
    id: GUILD,
    members: { me: { permissions: { has: () => options.canManage ?? true } } },
    channels: {
      cache: channels,
      create: async (input: { name: string; userLimit: number; parent: string; permissionOverwrites: unknown }) => {
        const { channel, state } = voiceChannel(`temp-${created.length + 1}`);
        created.push({ name: input.name, userLimit: input.userLimit, parent: input.parent, overwrites: input.permissionOverwrites });
        channels.set(channel.id, channel);
        (guild as { lastState?: typeof state }).lastState = state;

        return channel;
      },
    },
  };
  const member = (id: string, displayName: string) => ({
    id,
    displayName,
    user: { bot: false },
    guild,
    voice: {
      setChannel: async (channel: { id: string }) => {
        if (options.moveFails) throw new Error("Target user is not connected to voice.");

        moves.push(`${id}->${channel.id}`);
      },
    },
  });

  return { guild, member, created, moves, channels };
}

const stateOf = (guild: unknown, member: unknown, channel: { id: string } | null) =>
  ({ guild, member, channelId: channel?.id ?? null, channel }) as never;

function configured(context: HandlerContext, enabled = true) {
  const store = (context.communityService as unknown as { store: { configured: Map<string, unknown> } }).store;
  store.configured.set(GUILD, {
    ...DEFAULT_COMMUNITY_SETTINGS,
    voice: { enabled, hubChannelId: HUB, nameTemplate: "Salon de {user}", userLimit: 4 },
  });
}

test("entrer dans le salon d'origine crée un vocal au nom du membre, à côté, avec sa limite, et l'y déplace", async () => {
  const { context, communityStore } = createContext();
  configured(context);
  const world = server();
  const hub = voiceChannel(HUB).channel;
  const aiko = world.member("aiko", "Aiko");

  await handleTempVoice(context, stateOf(world.guild, aiko, null), stateOf(world.guild, aiko, hub));

  expect(world.created).toEqual([
    { name: "Salon de Aiko", userLimit: 4, parent: "categorie", overwrites: [{ id: "aiko", allow: [16n, 16777216n] }] },
  ]);
  expect(world.moves).toEqual(["aiko->temp-1"]);
  expect(communityStore.voices.get("temp-1")).toMatchObject({ ownerId: "aiko", guildId: GUILD });
});

test("fermé, ou sans les permissions du bot, ou pour un autre salon : rien n'est créé", async () => {
  const hub = voiceChannel(HUB).channel;
  const lobby = voiceChannel("autre").channel;

  const closed = createContext().context;
  configured(closed, false);
  const closedWorld = server();
  await handleTempVoice(
    closed,
    stateOf(closedWorld.guild, closedWorld.member("a", "A"), null),
    stateOf(closedWorld.guild, closedWorld.member("a", "A"), hub),
  );
  expect(closedWorld.created).toEqual([]);

  const noRights = createContext().context;
  configured(noRights);
  const noRightsWorld = server({ canManage: false });
  await handleTempVoice(
    noRights,
    stateOf(noRightsWorld.guild, noRightsWorld.member("a", "A"), null),
    stateOf(noRightsWorld.guild, noRightsWorld.member("a", "A"), hub),
  );
  expect(noRightsWorld.created).toEqual([]);

  const other = createContext().context;
  configured(other);
  const otherWorld = server();
  await handleTempVoice(
    other,
    stateOf(otherWorld.guild, otherWorld.member("a", "A"), null),
    stateOf(otherWorld.guild, otherWorld.member("a", "A"), lobby),
  );
  expect(otherWorld.created).toEqual([]);
});

test("un membre qui a déjà son vocal y est ramené au lieu d'en obtenir un second", async () => {
  const { context } = createContext();
  configured(context);
  const world = server();
  const hub = voiceChannel(HUB).channel;
  const aiko = world.member("aiko", "Aiko");

  await handleTempVoice(context, stateOf(world.guild, aiko, null), stateOf(world.guild, aiko, hub));
  await handleTempVoice(context, stateOf(world.guild, aiko, null), stateOf(world.guild, aiko, hub));

  expect(world.created).toHaveLength(1);
  expect(world.moves).toEqual(["aiko->temp-1", "aiko->temp-1"]);
});

test("un membre parti avant le déplacement ne laisse pas de salon vide", async () => {
  const { context, communityStore } = createContext();
  configured(context);
  const world = server({ moveFails: true });
  const hub = voiceChannel(HUB).channel;
  const aiko = world.member("aiko", "Aiko");

  await handleTempVoice(context, stateOf(world.guild, aiko, null), stateOf(world.guild, aiko, hub));

  expect((world.guild as { lastState?: { deleted: boolean } }).lastState?.deleted).toBe(true);
  expect(communityStore.voices.size).toBe(0);
});

test("le vocal temporaire est supprimé quand le dernier humain part ; pas tant qu'il en reste un, ni pour un salon ordinaire", async () => {
  const { context, communityService, communityStore } = createContext();
  configured(context);
  const world = server();
  const aiko = world.member("aiko", "Aiko");

  // Un salon ordinaire qui se vide n'est jamais supprimé.
  const ordinary = voiceChannel("ordinaire");
  await handleTempVoice(context, stateOf(world.guild, aiko, ordinary.channel), stateOf(world.guild, aiko, null));
  expect(ordinary.state.deleted).toBe(false);

  await communityService.registerTempVoice(GUILD, "temp-9", "zed");

  // Il reste quelqu'un : le salon vit.
  const busy = voiceChannel("temp-9", [{ id: "ami", bot: false }]);
  await handleTempVoice(context, stateOf(world.guild, aiko, busy.channel), stateOf(world.guild, aiko, null));
  expect(busy.state.deleted).toBe(false);

  // Il ne reste qu'un bot : le salon part avec lui.
  const onlyBot = voiceChannel("temp-9", [{ id: "musique", bot: true }]);
  await handleTempVoice(context, stateOf(world.guild, aiko, onlyBot.channel), stateOf(world.guild, aiko, null));
  expect(onlyBot.state.deleted).toBe(true);
  expect(communityStore.voices.size).toBe(0);
});

test("même fermée par le panneau, la fonction continue de nettoyer les vocaux déjà créés", async () => {
  const { context, communityService } = createContext();
  configured(context, false);
  const world = server();
  const aiko = world.member("aiko", "Aiko");
  await communityService.registerTempVoice(GUILD, "temp-9", "zed");
  const empty = voiceChannel("temp-9");

  await handleTempVoice(context, stateOf(world.guild, aiko, empty.channel), stateOf(world.guild, aiko, null));

  expect(empty.state.deleted).toBe(true);
});

test("au démarrage : un salon disparu est oublié, un salon vide supprimé, un salon occupé gardé, un serveur inconnu laissé", async () => {
  const { context, communityService, communityStore } = createContext();
  const gone = voiceChannel("gone");
  const empty = voiceChannel("empty");
  const busy = voiceChannel("busy", [{ id: "ami", bot: false }]);
  const client = {
    guilds: {
      cache: new Map([
        [
          GUILD,
          {
            channels: {
              cache: new Map([
                ["empty", empty.channel],
                ["busy", busy.channel],
              ]),
            },
          },
        ],
      ]),
    },
  };

  for (const id of ["gone", "empty", "busy"]) await communityService.registerTempVoice(GUILD, id, "zed");
  await communityService.registerTempVoice("autre-serveur", "ailleurs", "zed");

  expect(await sweepTempVoice(context, client as never)).toBe(2);
  expect(gone.state.deleted).toBe(false);
  expect(empty.state.deleted).toBe(true);
  expect(busy.state.deleted).toBe(false);
  expect([...communityStore.voices.keys()].sort()).toEqual(["ailleurs", "busy"]);
});
