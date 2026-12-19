import { expect, test } from "bun:test";

import { MemoryDeveloperStore } from "@/database/in-memory/memory-developer-store.ts";
import { DeveloperService } from "@/domain/developers/developer-service.ts";

const TEAM = "100000000000000001";
const MANUAL = "100000000000000002";
const STRANGER = "100000000000000003";
const NOW = new Date("2026-12-12T10:00:00Z");

test("avant toute réponse de Discord, seuls les identifiants de DEVELOPER_IDS comptent", () => {
  const service = new DeveloperService(new MemoryDeveloperStore(), [MANUAL]);

  expect(service.isDeveloper(MANUAL)).toBe(true);
  expect(service.isDeveloper(TEAM)).toBe(false);
  expect(new DeveloperService(new MemoryDeveloperStore(), []).isDeveloper(TEAM)).toBe(false);
});

test("l'équipe de l'application et DEVELOPER_IDS s'additionnent, et sont recopiés en base", async () => {
  const store = new MemoryDeveloperStore();
  const service = new DeveloperService(store, [MANUAL]);

  await service.refresh(async () => [TEAM], NOW);

  expect(service.isDeveloper(TEAM)).toBe(true);
  expect(service.isDeveloper(MANUAL)).toBe(true);
  expect(service.isDeveloper(STRANGER)).toBe(false);
  expect(store.entries).toEqual([
    { discordId: MANUAL, source: "env" },
    { discordId: TEAM, source: "application" },
  ]);
});

test("l'application prime quand un identifiant figure dans les deux sources", async () => {
  const store = new MemoryDeveloperStore();
  const service = new DeveloperService(store, [TEAM]);

  await service.refresh(async () => [TEAM], NOW);

  expect(store.entries).toEqual([{ discordId: TEAM, source: "application" }]);
});

test("quelqu'un retiré de l'équipe perd son accès à la synchronisation suivante", async () => {
  const store = new MemoryDeveloperStore();
  const service = new DeveloperService(store, []);

  await service.refresh(async () => [TEAM, STRANGER], NOW);
  await service.refresh(async () => [TEAM], NOW);

  expect(service.isDeveloper(STRANGER)).toBe(false);
  expect(store.entries.map((entry) => entry.discordId)).toEqual([TEAM]);
});

test("si Discord ne répond pas, la dernière liste est gardée et la base n'est pas touchée", async () => {
  const store = new MemoryDeveloperStore();
  const service = new DeveloperService(store, []);

  await service.refresh(async () => [TEAM], NOW);
  await service.refresh(async () => {
    throw new Error("Discord down");
  }, NOW);

  expect(service.isDeveloper(TEAM)).toBe(true);
  expect(store.entries).toEqual([{ discordId: TEAM, source: "application" }]);
});

test("si Discord ne répond pas dès le départ, la base n'est pas vidée", async () => {
  const store = new MemoryDeveloperStore();

  store.entries = [{ discordId: TEAM, source: "application" }];
  await new DeveloperService(store, []).refresh(async () => {
    throw new Error("Discord down");
  }, NOW);

  expect(store.entries).toEqual([{ discordId: TEAM, source: "application" }]);
});

test("une base en panne ne casse pas le bot et ne change pas les droits en mémoire", async () => {
  const service = new DeveloperService(
    {
      replace: async () => {
        throw new Error("db down");
      },
    },
    [],
  );

  await service.refresh(async () => [TEAM], NOW);

  expect(service.isDeveloper(TEAM)).toBe(true);
});

test("le nom et la photo lus sur Discord sont recopiés ; un profil introuvable garde le dernier connu", async () => {
  const store = new MemoryDeveloperStore();
  const service = new DeveloperService(store, []);
  const profile = { displayName: "Mika", avatarUrl: "https://cdn.discordapp.com/avatars/1/a.png?size=64" };

  await service.refresh(
    async () => [TEAM],
    NOW,
    async () => new Map([[TEAM, profile]]),
  );
  expect(store.entries).toEqual([{ discordId: TEAM, source: "application", profile }]);

  await service.refresh(
    async () => [TEAM],
    NOW,
    async () => new Map(),
  );
  expect(store.entries).toEqual([{ discordId: TEAM, source: "application", profile }]);

  await service.refresh(
    async () => [TEAM],
    NOW,
    async () => {
      throw new Error("Discord down");
    },
  );
  expect(service.isDeveloper(TEAM)).toBe(true);
  expect(store.entries[0]?.profile).toEqual(profile);
});
