import type { PGlite } from "@electric-sql/pglite";

/**
 * Salons de l'Activity : trois salons de démonstration. Le vrai bot rafraîchit ces lignes toutes les 15 s ; ici personne ne le
 * fait, donc `updated_at` est placé loin dans le futur pour qu'elles ne soient jamais jugées périmées par le panneau.
 */
export async function seedActivityRooms(client: PGlite, guildId: string, now: number): Promise<void> {
  const minute = 60_000;
  const rooms = [
    ["1700000000000000001", "poker", "open", 5, 4, 1, 48 * minute],
    ["1700000000000000002", "dice", "open", 3, 3, 0, 12 * minute],
    ["1700000000000000003", null, "voting", 2, 0, 0, 2 * minute],
  ] as const;

  for (const [channelId, game, phase, members, players, spectators, age] of rooms) {
    await client.query(
      `INSERT INTO activity_room (guild_id, channel_id, game, phase, members, players, spectators, opened_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + interval '30 days')`,
      [guildId, channelId, game, phase, members, players, spectators, new Date(now - age).toISOString()],
    );
  }
}
