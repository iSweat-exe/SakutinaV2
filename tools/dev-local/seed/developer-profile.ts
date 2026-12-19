import type { PGlite } from "@electric-sql/pglite";

import { DEV_USERS } from "./shared.ts";

/**
 * Mika (développeuse) a un profil à elle sur les deux serveurs de démonstration : l'éditeur d'embeds préremplit son aperçu
 * avec ces valeurs. Sur le second serveur elle n'a ni compte ni activité, pour voir le repli sur les exemples.
 */
export async function seedDeveloperProfile(client: PGlite, guildId: string, secondGuildId: string): Promise<void> {
  const me = DEV_USERS.owner.discordId;
  const day = (ago: number) => new Date(Date.now() - ago * 24 * 3_600_000).toISOString().slice(0, 10);

  await client.query(
    `INSERT INTO member_profile (guild_id, member_id, first_seen_at, joined_at, last_active_at, display_name, avatar, username, role_names)
     VALUES ($1, $3, now() - interval '200 days', now() - interval '190 days', now() - interval '1 hour', 'Mika', 'a1b2c3d4e5f60718293a4b5c6d7e8f90', 'mika', ARRAY['Moderator', 'Developer']),
            ($2, $3, now() - interval '30 days', now() - interval '30 days', now() - interval '2 days', NULL, NULL, 'mika', ARRAY[]::text[])`,
    [guildId, secondGuildId, me],
  );
  await client.query("INSERT INTO member_xp (guild_id, member_id, xp) VALUES ($1, $2, 14820)", [guildId, me]);
  await client.query("INSERT INTO economy_account (guild_id, member_id, wallet, bank) VALUES ($1, $2, 12450, 58000)", [guildId, me]);
  await client.query(
    "INSERT INTO member_job (guild_id, member_id, job_id, level, progress) VALUES ($1, $2, 'farming', 7, 120), ($1, $2, 'fishing', 3, 40)",
    [guildId, me],
  );

  for (let ago = 0; ago < 12; ago++) {
    await client.query(
      "INSERT INTO activity_daily (guild_id, member_id, day, messages, voice_seconds, characters) VALUES ($1, $2, $3::date, $4, $5, $6)",
      [guildId, me, day(ago), 40 + ago * 7, 1800 + ago * 420, 900],
    );
  }
}
