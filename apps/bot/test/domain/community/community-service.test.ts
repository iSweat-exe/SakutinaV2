import { expect, test } from "bun:test";

import { MemoryCommunityStore } from "@/database/in-memory/memory-community-store.ts";
import { CommunityError } from "@/domain/community/community-error.ts";
import { COMMUNITY_SETTINGS_TTL_MS, CommunityService } from "@/domain/community/community-service.ts";
import { DEFAULT_COMMUNITY_SETTINGS, SUGGESTION_COOLDOWN_MS } from "@/domain/community/community-types.ts";

const GUILD = "guild-1";
const DAY = 24 * 60 * 60_000;

function setup() {
  const clock = { now: Date.UTC(2026, 5, 1) };
  const store = new MemoryCommunityStore();
  const service = new CommunityService(store, () => clock.now);

  return { clock, store, service };
}

const open = (store: MemoryCommunityStore) =>
  store.configured.set(GUILD, { ...DEFAULT_COMMUNITY_SETTINGS, suggestions: { enabled: true, channelId: "salon" } });

test("sans réglage, tout est coupé", async () => {
  const { service } = setup();

  expect(await service.settings(GUILD)).toEqual(DEFAULT_COMMUNITY_SETTINGS);
  await expect(service.assertCanSuggest(GUILD, "a")).rejects.toMatchObject({ code: "suggestions_off" });
});

test("les réglages sont mis en cache quelques secondes, puis relus", async () => {
  const { clock, store, service } = setup();

  await service.settings(GUILD);
  open(store);
  expect((await service.settings(GUILD)).suggestions.enabled).toBe(false);

  clock.now += COMMUNITY_SETTINGS_TTL_MS + 1;
  expect((await service.settings(GUILD)).suggestions.enabled).toBe(true);
});

test("ouvertes mais sans salon : refusées", async () => {
  const { store, service } = setup();
  store.configured.set(GUILD, { ...DEFAULT_COMMUNITY_SETTINGS, suggestions: { enabled: true, channelId: null } });

  await expect(service.assertCanSuggest(GUILD, "a")).rejects.toBeInstanceOf(CommunityError);
});

test("le délai entre deux suggestions est par membre et par serveur, et finit par passer", async () => {
  const { clock, store, service } = setup();
  open(store);

  expect(await service.assertCanSuggest(GUILD, "a")).toEqual({ enabled: true, channelId: "salon" });
  await service.recordSuggestion(GUILD, "a", "salon", "m1");

  await expect(service.assertCanSuggest(GUILD, "a")).rejects.toMatchObject({ code: "cooldown", retryAfterMs: SUGGESTION_COOLDOWN_MS });
  await service.assertCanSuggest(GUILD, "b");

  clock.now += SUGGESTION_COOLDOWN_MS - 1_000;
  await expect(service.assertCanSuggest(GUILD, "a")).rejects.toMatchObject({ code: "cooldown", retryAfterMs: 1_000 });

  clock.now += 1_000;
  await service.assertCanSuggest(GUILD, "a");
});

test("une suggestion se retrouve par son message ; la purge retire celles de plus de 30 jours ; /me forget efface l'auteur", async () => {
  const { clock, service } = setup();

  await service.recordSuggestion(GUILD, "a", "salon", "vieux");
  clock.now += 31 * DAY;
  await service.recordSuggestion(GUILD, "a", "salon", "recent");
  await service.recordSuggestion(GUILD, "b", "salon", "autre");

  expect(await service.suggestionByMessage("recent")).toMatchObject({ authorId: "a" });
  expect(await service.purgeSuggestions(new Date(clock.now))).toBe(1);
  expect(await service.suggestionByMessage("vieux")).toBeNull();

  await service.forget(GUILD, "a");
  expect(await service.suggestionByMessage("recent")).toBeNull();
  expect(await service.suggestionByMessage("autre")).not.toBeNull();
});

test("les vocaux temporaires sont suivis puis oubliés", async () => {
  const { service } = setup();

  await service.registerTempVoice(GUILD, "v1", "zed");
  expect(await service.tempVoice("v1")).toMatchObject({ ownerId: "zed", guildId: GUILD });
  expect(await service.allTempVoice()).toHaveLength(1);
  expect(await service.releaseTempVoice("v1")).toBe(true);
  expect(await service.releaseTempVoice("v1")).toBe(false);
  expect(await service.tempVoice("v1")).toBeNull();
});
