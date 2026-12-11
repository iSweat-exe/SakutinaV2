import { expect, test } from "bun:test";

import {
  MAX_CONTENT_LENGTH,
  MAX_FILE_BYTES,
  MESSAGE_TTL_MS,
  MessageCache,
  type CachedFile,
  type CachedMessage,
} from "@/domain/community/message-cache.ts";

const T0 = Date.UTC(2026, 5, 1);

const message = (id: string, overrides: Partial<CachedMessage> = {}): CachedMessage => ({
  id,
  guildId: "g",
  channelId: "c",
  authorId: "a",
  text: `texte ${id}`,
  files: [],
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

  expect(cache.edit("g", "1", "après", T0)).toMatchObject({ text: "avant" });
  expect(cache.get("g", "1", T0)).toMatchObject({ text: "après" });
  expect(cache.edit("g", "inconnu", "x", T0)).toBeNull();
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

const file = (name: string): CachedFile => ({
  name,
  url: `https://cdn.discordapp.com/attachments/1/2/${name}`,
  size: 10,
  contentType: "image/png",
});
const bytes = (size: number) => new Uint8Array(size).fill(7);

test("les octets d'une pièce jointe suivent le message : rendus à la suppression, puis oubliés", () => {
  const cache = new MessageCache();
  cache.remember(message("1", { files: [file("a.png"), file("b.png")] }));

  expect(cache.attachData("g", "1", 0, bytes(100), T0)).toBe(true);
  expect(cache.bytes).toBe(100);

  const taken = cache.take("g", "1", T0);

  expect(taken?.data.map((entry) => entry?.byteLength ?? null)).toEqual([100, null]);
  expect(cache.bytes).toBe(0);
});

test("des octets ne sont gardés que pour un message présent, une pièce qui existe, et dans les limites", () => {
  const cache = new MessageCache(1_000, MESSAGE_TTL_MS, 1_000);
  cache.remember(message("1", { files: [file("a.png"), file("b.png")] }));

  expect(cache.attachData("g", "inconnu", 0, bytes(10), T0)).toBe(false);
  expect(cache.attachData("g", "1", 5, bytes(10), T0)).toBe(false);
  expect(cache.attachData("g", "1", 0, bytes(MAX_FILE_BYTES + 1), T0)).toBe(false);
  // Deux pièces de 5 Mo dépassent les 8 Mo d'un message : la seconde reste un lien.
  expect(cache.attachData("g", "1", 0, bytes(5 * 1024 * 1024), T0)).toBe(false);
  expect(cache.bytes).toBe(0);
});

test("au-delà du total gardé, les plus anciens octets sont oubliés d'abord", () => {
  const cache = new MessageCache(1_000, MESSAGE_TTL_MS, 250);
  for (const id of ["1", "2", "3"]) cache.remember(message(id, { files: [file("a.png")] }));

  expect(cache.attachData("g", "1", 0, bytes(100), T0)).toBe(true);
  expect(cache.attachData("g", "2", 0, bytes(100), T0)).toBe(true);
  expect(cache.attachData("g", "3", 0, bytes(100), T0)).toBe(true);

  expect(cache.bytes).toBe(200);
  expect(cache.take("g", "1", T0)?.data).toEqual([null]);
  expect(cache.take("g", "3", T0)?.data[0]?.byteLength).toBe(100);
});

test("les octets partent avec /me forget, la fermeture du journal, le balayage et la sortie du message", () => {
  const cache = new MessageCache();
  const add = (id: string, overrides: Partial<CachedMessage> = {}) => {
    cache.remember(message(id, { files: [file("a.png")], ...overrides }));
    cache.attachData(overrides.guildId ?? "g", id, 0, bytes(50), overrides.createdAt ?? T0);
  };

  add("1");
  add("2", { authorId: "b" });
  add("3", { guildId: "h" });
  add("4", { createdAt: T0 - MESSAGE_TTL_MS - 5 });
  expect(cache.bytes).toBe(200);

  cache.forgetMember("b");
  expect(cache.bytes).toBe(150);
  cache.sweep(T0);
  expect(cache.bytes).toBe(100);
  cache.forgetGuild("h");
  expect(cache.bytes).toBe(50);
  cache.forgetMember("a");
  expect(cache.bytes).toBe(0);

  const small = new MessageCache(1);
  small.remember(message("1", { files: [file("a.png")] }));
  small.attachData("g", "1", 0, bytes(50), T0);
  small.remember(message("2"));
  expect(small.bytes).toBe(0);
});
