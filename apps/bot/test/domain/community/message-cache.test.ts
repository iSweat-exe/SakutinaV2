import { expect, test } from "bun:test";

import { MAX_CONTENT_LENGTH, MESSAGE_TTL_MS, MessageCache, type CachedMessage } from "@/domain/community/message-cache.ts";

const T0 = Date.UTC(2026, 5, 1);

const message = (id: string, overrides: Partial<CachedMessage> = {}): CachedMessage => ({
  id,
  guildId: "g",
  channelId: "c",
  authorId: "a",
  text: `texte ${id}`,
  attachments: 0,
  createdAt: T0,
  ...overrides,
});

test("un message gardé se retrouve, pas après sa durée de garde, et le texte est coupé", () => {
  const cache = new MessageCache();
  cache.remember(message("1", { text: "x".repeat(MAX_CONTENT_LENGTH + 500) }));

  expect(cache.get("g", "1", T0)?.text).toHaveLength(MAX_CONTENT_LENGTH);
  expect(cache.get("g", "1", T0 + MESSAGE_TTL_MS)).not.toBeNull();
  expect(cache.get("g", "1", T0 + MESSAGE_TTL_MS + 1)).toBeNull();
  expect(cache.get("autre", "1", T0)).toBeNull();
});

test("au-delà de la limite par serveur, les plus anciens sortent d'abord, sans toucher aux autres serveurs", () => {
  const cache = new MessageCache(3);

  for (const id of ["1", "2", "3", "4"]) cache.remember(message(id));
  cache.remember(message("x", { guildId: "autre" }));

  expect(cache.get("g", "1", T0)).toBeNull();
  expect(["2", "3", "4"].map((id) => cache.get("g", id, T0) !== null)).toEqual([true, true, true]);
  expect(cache.get("autre", "x", T0)).not.toBeNull();
});

test("modifier renvoie l'ancienne version et garde la nouvelle ; un message inconnu n'est pas inventé", () => {
  const cache = new MessageCache();
  cache.remember(message("1", { text: "avant" }));

  expect(cache.edit("g", "1", "après", 2, T0)).toMatchObject({ text: "avant" });
  expect(cache.get("g", "1", T0)).toMatchObject({ text: "après", attachments: 2 });
  expect(cache.edit("g", "inconnu", "x", 0, T0)).toBeNull();
  expect(cache.get("g", "inconnu", T0)).toBeNull();
});

test("supprimer retire le message de la mémoire en le rendant", () => {
  const cache = new MessageCache();
  cache.remember(message("1"));

  expect(cache.take("g", "1", T0)).toMatchObject({ id: "1" });
  expect(cache.take("g", "1", T0)).toBeNull();
  expect(cache.size).toBe(0);
});

test("/me forget : tout ce qu'un membre a écrit part, sur tous les serveurs, et seulement lui", () => {
  const cache = new MessageCache();
  cache.remember(message("1"));
  cache.remember(message("2", { guildId: "h" }));
  cache.remember(message("3", { authorId: "b" }));

  expect(cache.forgetMember("a")).toBe(2);
  expect(cache.size).toBe(1);
  expect(cache.get("g", "3", T0)).not.toBeNull();
});

test("fermer le journal vide le serveur ; le balayage retire ce qui a expiré", () => {
  const cache = new MessageCache();
  cache.remember(message("1"));
  cache.remember(message("2", { createdAt: T0 + MESSAGE_TTL_MS }));
  cache.remember(message("3", { guildId: "h" }));

  expect(cache.sweep(T0 + MESSAGE_TTL_MS + 1)).toBe(2);
  expect(cache.size).toBe(1);
  expect(cache.hasGuild("g")).toBe(true);
  expect(cache.hasGuild("h")).toBe(false);

  cache.forgetGuild("g");
  expect(cache.hasGuild("g")).toBe(false);
  expect(cache.size).toBe(0);
});
