import { expect, test } from "bun:test";

import { enforceCounting } from "@/discord/community/counting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { DEFAULT_COMMUNITY_SETTINGS } from "@/domain/community/community-types.ts";
import { GUILD, createContext } from "../../support/fakes.ts";

const CHANNEL = "compteur";

type Fake = { id: string; content: string; author: { bot: boolean }; deleted: boolean };

/** Un salon où `history` (du plus ancien au plus récent) est déjà écrit ; fetch respecte `before` et `limit`. */
function counter(history: readonly [string, string, boolean?][], open = true) {
  const { context, communityStore } = createContext();
  const log: Fake[] = history.map(([id, content, bot]) => ({ id, content, author: { bot: bot ?? false }, deleted: false }));

  if (open) {
    communityStore.configured.set(GUILD, { ...DEFAULT_COMMUNITY_SETTINGS, counting: { channelId: CHANNEL } });
  }

  const fetchCalls: unknown[] = [];
  const channel = {
    messages: {
      fetch: async ({ limit, before }: { limit: number; before: string }) => {
        fetchCalls.push({ limit, before });
        const older = log.filter((entry) => !entry.deleted && Number(entry.id) < Number(before)).reverse();

        return new Map(older.slice(0, limit).map((entry) => [entry.id, entry]));
      },
    },
  };

  const post = (id: string, content: string, channelId = CHANNEL) => {
    const entry: Fake = { id, content, author: { bot: false }, deleted: false };
    log.push(entry);

    return {
      ...entry,
      guildId: GUILD,
      channelId,
      channel,
      delete: async () => void (entry.deleted = true),
      entry,
    };
  };

  const send = async (id: string, content: string, channelId = CHANNEL) => {
    const message = post(id, content, channelId);
    const removed = await enforceCounting(context as HandlerContext, message as never);

    return { removed, deleted: message.entry.deleted };
  };

  return { send, fetchCalls };
}

test("le premier message d'un salon vide doit être 1", async () => {
  const { send } = counter([]);

  expect((await send("1", "2")).deleted).toBe(true);
  expect((await send("2", "1")).deleted).toBe(false);
});

test("un nombre qui suit le précédent est gardé, un autre est supprimé", async () => {
  const { send } = counter([
    ["1", "1"],
    ["2", "2"],
  ]);

  expect((await send("3", "3")).removed).toBe(false);
  expect((await send("4", "3")).removed).toBe(true);
  expect((await send("5", "5")).removed).toBe(true);
  expect((await send("6", "4")).removed).toBe(false);
});

test("un message qui n'est pas un nombre est supprimé", async () => {
  const { send } = counter([["1", "1"]]);

  expect((await send("2", "bonjour")).deleted).toBe(true);
  expect((await send("3", "2 super")).deleted).toBe(true);
  expect((await send("4", "2")).deleted).toBe(false);
});

test("seul le message précédent est lu, pas tout le salon", async () => {
  const history = Array.from({ length: 500 }, (_, index): [string, string] => [String(index + 1), String(index + 1)]);
  const { send, fetchCalls } = counter(history);

  expect((await send("501", "501")).deleted).toBe(false);
  expect(fetchCalls).toEqual([{ limit: 1, before: "501" }]);
});

test("du bruit laissé pendant une panne est ignoré : on repart du dernier nombre", async () => {
  const { send } = counter([
    ["1", "1"],
    ["2", "2"],
    ["3", "salut"],
    ["4", "notice du bot", true],
  ]);

  expect((await send("5", "3")).deleted).toBe(false);
});

test("deux messages identiques postés en même temps : un seul passe", async () => {
  const { send } = counter([["1", "1"]]);
  const [first, second] = await Promise.all([send("2", "2"), send("3", "2")]);

  expect(first.deleted).toBe(false);
  expect(second.deleted).toBe(true);
});

test("hors du salon du compteur, ou compteur éteint, rien n'est touché", async () => {
  const other = counter([], true);
  const off = counter([], false);

  expect((await other.send("1", "bonjour", "general")).deleted).toBe(false);
  expect((await off.send("1", "bonjour")).deleted).toBe(false);
});
