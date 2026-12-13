import { expect, test } from "bun:test";

import { forEachGuildByShard } from "@/discord/guilds/by-shard.ts";

const guild = (id: string, shardId: number) => ({ id, shardId });
const tick = () => new Promise((resolve) => setTimeout(resolve, 2));

test("un serveur à la fois dans un shard, les shards en parallèle", async () => {
  const running = new Map<number, number>();
  const peakByShard = new Map<number, number>();
  let peakTotal = 0;
  let total = 0;

  await forEachGuildByShard(
    [guild("a", 0), guild("b", 0), guild("c", 1), guild("d", 1), guild("e", 0), guild("f", 2)],
    async ({ shardId }) => {
      running.set(shardId, (running.get(shardId) ?? 0) + 1);
      total += 1;
      peakByShard.set(shardId, Math.max(peakByShard.get(shardId) ?? 0, running.get(shardId)!));
      peakTotal = Math.max(peakTotal, total);
      await tick();
      running.set(shardId, running.get(shardId)! - 1);
      total -= 1;
    },
  );

  expect([...peakByShard.values()]).toEqual([1, 1, 1]);
  expect(peakTotal).toBe(3);
});

test("l'ordre des serveurs d'un même shard est conservé", async () => {
  const order: string[] = [];

  await forEachGuildByShard([guild("a", 0), guild("b", 1), guild("c", 0), guild("d", 0)], async ({ id, shardId }) => {
    await tick();

    if (shardId === 0) {
      order.push(id);
    }
  });

  expect(order).toEqual(["a", "c", "d"]);
});

test("un serveur en échec n'empêche pas les suivants, l'erreur est relancée à la fin", async () => {
  const done: string[] = [];

  await expect(
    forEachGuildByShard([guild("a", 0), guild("b", 0), guild("c", 1)], async ({ id }) => {
      if (id === "a") {
        throw new Error("fetch failed");
      }

      done.push(id);
    }),
  ).rejects.toThrow("fetch failed");

  expect(done.sort()).toEqual(["b", "c"]);
});

test("aucun serveur : rien à faire", async () => {
  await forEachGuildByShard([], async () => {
    throw new Error("unreachable");
  });
});
