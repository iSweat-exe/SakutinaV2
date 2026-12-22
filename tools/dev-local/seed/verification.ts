import type { PGlite } from "@electric-sql/pglite";

import { DEV_USERS, memberId } from "./shared.ts";

/** Anti-bot verification: two live gates, one waiting for the bot to post it, and a day of verifications from several countries. */
export async function seedVerification(client: PGlite, guildId: string, now: number): Promise<void> {
  const hour = 3_600_000;
  const owner = DEV_USERS.owner.discordId;

  const gate = async (channel: string, role: string, title: string, label: string, status: string, message: string | null) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO verification_gate (guild_id, channel_id, message_id, role_id, title, button_label, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [guildId, channel, message, role, title, label, status, owner],
    );

    return rows[0]!.id;
  };

  const main = await gate("1500000000000000001", "1600000000000000004", "Verify you are human", "Verify", "posted", "1700000000000000001");
  await gate("1500000000000000002", "1600000000000000002", "Join the players", "I am a player", "pending", null);

  const records: ReadonlyArray<readonly [number, string, number, number, ReadonlyArray<{ code: string; count?: number }>]> = [
    [1, "FR", 0, 2, []],
    [2, "US", 0, 3, []],
    [3, "JP", 0, 5, []],
    [
      4,
      "DE",
      45,
      7,
      [
        { code: "raid", count: 1 },
        { code: "shared_fingerprint", count: 2 },
      ],
    ],
    [5, "BR", 0, 9, []],
    [6, "GB", 0, 14, []],
    [
      7,
      "CA",
      72,
      20,
      [
        { code: "nuke", count: 1 },
        { code: "ban", count: 2 },
        { code: "shared_ip", count: 3 },
      ],
    ],
  ];

  for (const [index, country, score, ago, reasons] of records) {
    await client.query("UPDATE member_profile SET display_name = $3 WHERE guild_id = $1 AND member_id = $2", [
      guildId,
      memberId(index),
      ["Aiko", "Ren", "Sora", "Hana", "Yuki", "Kaito", "Mika"][index - 1],
    ]);
    await client.query(
      `INSERT INTO verification_record (guild_id, gate_id, user_id, ip_hash, fingerprint_hash, user_agent, country, risk_score, risk_reasons, role_given, verified_at)
       VALUES ($1, $2, $3, $4, $5, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0 Safari/537.36', $6, $7, $8::jsonb, true, $9)`,
      [guildId, main, memberId(index), `ip-${index}`, `fp-${index}`, country, score, JSON.stringify(reasons), new Date(now - ago * hour)],
    );
  }
}
