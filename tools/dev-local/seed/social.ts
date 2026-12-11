import type { PGlite } from "@electric-sql/pglite";

import { memberId } from "./shared.ts";

/** Social : quelques compteurs d'interactions, un GIF du serveur et une action fermée. Aucun mariage : il est global. */
export async function seedSocial(client: PGlite, guildId: string): Promise<void> {
  const counts = [
    [0, "hug", 14],
    [0, "pat", 6],
    [0, "kiss", 2],
    [1, "hug", 9],
    [1, "cuddle", 4],
    [2, "pat", 7],
    [2, "highfive", 3],
    [3, "bite", 1],
  ] as const;
  for (const [member, action, count] of counts) {
    await client.query("INSERT INTO social_count (guild_id, member_id, action, count) VALUES ($1, $2, $3, $4)", [
      guildId,
      memberId(member),
      action,
      count,
    ]);
  }
  await client.query(
    "INSERT INTO social_gif (id, guild_id, action, url) VALUES (gen_random_uuid(), $1, 'hug', 'https://media.example.com/server-hug.gif')",
    [guildId],
  );
  await client.query("INSERT INTO social_action (guild_id, action, enabled) VALUES ($1, 'bite', false)", [guildId]);
}
