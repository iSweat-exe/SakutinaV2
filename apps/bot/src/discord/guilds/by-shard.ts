/**
 * Runs `task` for every guild: one guild at a time within a shard, all the shards side by side. The gateway limits the
 * requests that fetch members per shard, so a shard's guilds must queue, but another shard has its own allowance. With one
 * shard this is the plain sequential loop. A failing task does not stop the others; the first error is thrown at the end.
 */
export async function forEachGuildByShard<Guild extends Readonly<{ shardId: number }>>(
  guilds: readonly Guild[],
  task: (guild: Guild) => Promise<void>,
): Promise<void> {
  const shards = new Map<number, Guild[]>();

  for (const guild of guilds) {
    shards.set(guild.shardId, [...(shards.get(guild.shardId) ?? []), guild]);
  }

  const failures: unknown[] = [];

  await Promise.all(
    [...shards.values()].map(async (queue) => {
      for (const guild of queue) {
        try {
          await task(guild);
        } catch (error) {
          failures.push(error);
        }
      }
    }),
  );

  if (failures.length > 0) {
    throw failures[0];
  }
}
