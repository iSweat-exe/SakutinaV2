import type { PGlite } from "@electric-sql/pglite";

import { DEV_USERS, memberId } from "./shared.ts";

/** Anti-Raid : protection active, quatre raids passés et quelques arrivées des dix dernières minutes. */
export async function seedAntiRaid(client: PGlite, guildId: string, now: number): Promise<void> {
  const minute = 60_000;
  const day = 24 * 60 * minute;

  await client.query(
    `INSERT INTO guild_settings (guild_id, antiraid_enabled, antiraid_action) VALUES ($1, true, 'quarantine')
     ON CONFLICT (guild_id) DO UPDATE SET antiraid_enabled = true, antiraid_action = 'quarantine'`,
    [guildId],
  );

  const raids = [
    {
      ago: 8 * day,
      minutes: 6,
      joins: 38,
      window: 22,
      action: "quarantine",
      actioned: 38,
      failed: 0,
      locked: 14,
      trigger: "burst",
      by: null,
    },
    { ago: 20 * day, minutes: 3, joins: 24, window: 30, action: "kick", actioned: 22, failed: 2, locked: 14, trigger: "burst", by: null },
    {
      ago: 29 * day,
      minutes: 41,
      joins: 61,
      window: 30,
      action: "ban",
      actioned: 61,
      failed: 0,
      locked: 13,
      trigger: "manual",
      by: DEV_USERS.owner.discordId,
    },
    { ago: 35 * day, minutes: 2, joins: 19, window: 18, action: "watch", actioned: 0, failed: 0, locked: 0, trigger: "burst", by: null },
  ];

  for (const raid of raids) {
    const started = new Date(now - raid.ago);
    await client.query(
      `INSERT INTO raid_event (id, guild_id, started_at, ended_at, trigger, started_by, ended_by, joins, window_seconds, action, actioned, failed, locked_channels)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $5, $6, $7, $8, $9, $10, $11)`,
      [
        guildId,
        started,
        new Date(started.getTime() + raid.minutes * minute),
        raid.trigger,
        raid.by,
        raid.joins,
        raid.window,
        raid.action,
        raid.actioned,
        raid.failed,
        raid.locked,
      ],
    );
  }

  // Salons où le bot peut écrire (choix du salon d'alertes) ; « logs » reçoit déjà les alertes.
  const channels = [
    ["1500000000000000001", "général", null, 1],
    ["1500000000000000002", "annonces", null, 2],
    ["1500000000000000003", "logs", "Staff", 1001],
  ] as const;
  for (const [id, name, category, position] of channels) {
    await client.query("INSERT INTO guild_channel (guild_id, channel_id, name, category, position) VALUES ($1, $2, $3, $4, $5)", [
      guildId,
      id,
      name,
      category,
      position,
    ]);
  }
  await client.query("UPDATE guild_settings SET alert_channel_id = $2 WHERE guild_id = $1", [guildId, channels[2][0]]);

  // Salons vocaux visibles du bot (salon d'origine des vocaux temporaires) et un vocal temporaire déjà créé.
  const voices = [
    ["1500000000000000011", "Salon vocal", "Vocal", 2001],
    ["1500000000000000012", "Créer mon salon", "Vocal", 2002],
  ] as const;
  for (const [id, name, category, position] of voices) {
    await client.query("INSERT INTO guild_voice_channel (guild_id, channel_id, name, category, position) VALUES ($1, $2, $3, $4, $5)", [
      guildId,
      id,
      name,
      category,
      position,
    ]);
  }

  // Arrivées récentes : un compte ancien et deux comptes de quelques jours.
  const young = (n: number) => String(((BigInt(now - 3 * day) - 1_420_070_400_000n) << 22n) + BigInt(n));
  for (const [ago, id] of [
    [2, memberId(3)],
    [4, young(1)],
    [7, young(2)],
  ] as const) {
    await client.query(
      "INSERT INTO audit_event (id, action, guild_id, occurred_at, target_id, metadata) VALUES (gen_random_uuid(), 'member.joined', $1, $2, $3, '{}')",
      [guildId, new Date(now - ago * minute), id],
    );
  }
}
