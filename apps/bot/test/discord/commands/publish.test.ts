import { expect, test } from "bun:test";
import type { REST } from "discord.js";

import { commandPayload, covers, publishCommands } from "@/discord/commands/publish.ts";

const APP = "111111111111111111";
const GUILD = "222222222222222222";

/** Un faux REST : `current` est ce que Discord a déjà ; chaque appel est noté. */
function fakeRest(current: unknown[], legacy: unknown[] = []) {
  const calls: string[] = [];
  const puts: { route: string; body: unknown }[] = [];
  const rest = {
    get: async (route: string) => {
      calls.push(`GET ${route}`);

      return route.includes("guilds") ? legacy : current;
    },
    put: async (route: string, options: { body: unknown }) => {
      puts.push({ route, body: options.body });
    },
  } as unknown as Pick<REST, "get" | "put">;

  return { rest, calls, puts };
}

/** Ce que Discord renvoie : nos commandes, plus ses propres champs. */
const asDiscordSees = () =>
  commandPayload().map((command, index) => ({ ...command, id: String(index), version: "1", application_id: APP, nsfw: false }));

const OUTSIDE_SERVERS = ["interact", "marry", "social", "bot"];

test("les commandes sont publiées pour un serveur seulement, sauf /interact, /marry, /social et /bot : aussi en message privé et en installation utilisateur", () => {
  const body = commandPayload();

  expect(body.map((command) => command.name)).toEqual(expect.arrayContaining(["shop", "player", "shop-admin", "economy"]));

  for (const command of body.filter((published) => !OUTSIDE_SERVERS.includes(published.name))) {
    expect(command.contexts, command.name).toEqual([0]);
    expect(command.integration_types, command.name).toEqual([0]);
  }

  for (const name of OUTSIDE_SERVERS) {
    const command = body.find((published) => published.name === name)!;

    // Serveur (0), message privé avec le bot (1), conversation privée (2) ; installation serveur (0) et utilisateur (1).
    expect(command.contexts, name).toEqual([0, 1, 2]);
    expect(command.integration_types, name).toEqual([0, 1]);
  }
});

test("covers : ne compare que ce que nous envoyons, tableaux de même taille", () => {
  expect(covers({ a: 1, b: { c: [1, 2] } }, { a: 1, b: { c: [1, 2], d: 9 }, z: 0 })).toBe(true);
  expect(covers({ a: 1 }, { a: 2 })).toBe(false);
  expect(covers({ a: 1 }, {})).toBe(false);
  expect(covers([1, 2], [1, 2, 3])).toBe(false);
  expect(covers({ a: undefined }, {})).toBe(true);
  expect(covers({ a: [] }, { a: {} })).toBe(false);
});

test("Discord n'a rien : tout est publié, en un seul appel", async () => {
  const { rest, puts } = fakeRest([]);
  const result = await publishCommands({ rest, applicationId: APP });

  expect(result).toMatchObject({ published: true, legacyRemoved: false });
  expect(puts).toHaveLength(1);
  expect(puts[0]!.route).toBe(`/applications/${APP}/commands`);
  expect(puts[0]!.body).toEqual(commandPayload());
});

test("Discord a déjà exactement les mêmes commandes : rien n'est republié, un redémarrage ne coûte qu'une lecture", async () => {
  const { rest, calls, puts } = fakeRest(asDiscordSees());
  const result = await publishCommands({ rest, applicationId: APP });

  expect(result).toMatchObject({ published: false });
  expect(puts).toEqual([]);
  expect(calls).toEqual([`GET /applications/${APP}/commands`]);
});

test("une commande modifiée, ajoutée ou retirée déclenche la publication", async () => {
  const changed = asDiscordSees();
  changed[0] = { ...changed[0]!, description: "Ancienne description" };
  expect((await publishCommands({ ...fakeRest(changed), applicationId: APP })).published).toBe(true);

  const removedFromDiscord = asDiscordSees().slice(1);
  expect((await publishCommands({ ...fakeRest(removedFromDiscord), applicationId: APP })).published).toBe(true);

  const extraOnDiscord = [...asDiscordSees(), { id: "x", name: "ancienne", description: "d", type: 1 }];
  expect((await publishCommands({ ...fakeRest(extraOnDiscord), applicationId: APP })).published).toBe(true);
});

test("`force` publie même si Discord est à jour", async () => {
  const { rest, puts } = fakeRest(asDiscordSees());
  const result = await publishCommands({ rest, applicationId: APP, force: true });

  expect(result.published).toBe(true);
  expect(puts).toHaveLength(1);
});

const ENTRY_POINT = { id: "ep1", application_id: APP, name: "launch", description: "Lancer", type: 4, handler: 2 };

test("le point d'entrée de l'Activity ne compte pas pour la comparaison : à jour, rien n'est republié", async () => {
  const { rest, puts } = fakeRest([...asDiscordSees(), ENTRY_POINT]);

  expect(await publishCommands({ rest, applicationId: APP })).toMatchObject({ published: false });
  expect(puts).toEqual([]);
});

test("une publication renvoie le point d'entrée tel quel : Discord refuse de le voir disparaître", async () => {
  const changed = asDiscordSees();
  changed[0] = { ...changed[0]!, description: "Ancienne description" };

  for (const force of [false, true]) {
    const { rest, puts } = fakeRest(force ? [...asDiscordSees(), ENTRY_POINT] : [...changed, ENTRY_POINT]);

    await publishCommands({ rest, applicationId: APP, force });

    expect(puts[0]!.body).toEqual([...commandPayload(), ENTRY_POINT]);
  }
});

test("les anciennes commandes du serveur historique sont retirées une fois, pas à chaque démarrage", async () => {
  const withLegacy = fakeRest(asDiscordSees(), [{ id: "old", name: "ancienne" }]);
  const first = await publishCommands({ rest: withLegacy.rest, applicationId: APP, legacyGuildId: GUILD });

  expect(first).toMatchObject({ published: false, legacyRemoved: true });
  expect(withLegacy.puts).toEqual([{ route: `/applications/${APP}/guilds/${GUILD}/commands`, body: [] }]);

  const clean = fakeRest(asDiscordSees(), []);
  const second = await publishCommands({ rest: clean.rest, applicationId: APP, legacyGuildId: GUILD });

  expect(second).toMatchObject({ published: false, legacyRemoved: false });
  expect(clean.puts).toEqual([]);
});
