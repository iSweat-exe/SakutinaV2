import type { PGlite } from "@electric-sql/pglite";

import { memberId } from "./shared.ts";

/** Anti-Nuke : protection active, une photo récente, une attaque réparée et une autre arrêtée à temps. */
export async function seedAntiNuke(client: PGlite, guildId: string, now: number): Promise<void> {
  const minute = 60_000;
  const day = 24 * 60 * minute;

  await client.query("INSERT INTO anti_nuke_settings (guild_id, enabled, trusted_ids) VALUES ($1, true, $2)", [guildId, [memberId(1)]]);

  for (const [id, name, bot] of [
    [memberId(1), "Celena", false],
    [memberId(2), "Rafaux", false],
    [memberId(3), "MEE6", true],
  ] as const) {
    await client.query("INSERT INTO anti_nuke_staff (guild_id, member_id, name, bot) VALUES ($1, $2, $3, $4)", [guildId, id, name, bot]);
  }

  const snapshot = "00000000-0000-4000-8000-00000000a001";
  const taken = new Date(now - 12 * minute);
  await client.query(
    `INSERT INTO anti_nuke_snapshot (id, guild_id, created_at, taken_at, hash, channel_count, role_count, data)
     VALUES ($1, $2, $3, $3, 'demo', 24, 11, $4)`,
    [snapshot, guildId, taken, JSON.stringify({ server: { name: "Uwu Server" }, roles: [], channels: [] })],
  );

  const incidents = [
    {
      ago: 7 * day,
      stoppedAfter: 40_000,
      trigger: "channels_deleted",
      actor: { name: null, bot: true },
      items: [
        ["channel_delete", 6],
        ["role_delete", 2],
      ] as const,
      restored: { channels: 6, roles: 2 },
      log: [
        [0, "limit", { trigger: "channels_deleted" }],
        [1_000, "response", { outcome: "roles_removed", webhooks: 2, bots: 0 }],
        [27_000, "restored", { channels: 6, roles: 2, unbanned: 0, failed: 0 }],
        [40_000, "alerted", {}],
      ] as const,
    },
    {
      ago: 21 * day,
      stoppedAfter: 1_000,
      trigger: "webhooks",
      actor: { name: "Compromised account", bot: false },
      items: [["webhook_create", 3]] as const,
      restored: null,
      log: [
        [0, "limit", { trigger: "webhooks" }],
        [1_000, "response", { outcome: "roles_removed", webhooks: 3, bots: 0 }],
        [1_000, "nothing_to_restore", {}],
      ] as const,
    },
  ];

  for (const [index, incident] of incidents.entries()) {
    const id = `00000000-0000-4000-8000-00000000b00${index + 1}`;
    const opened = now - incident.ago;
    const stopped = new Date(opened + incident.stoppedAfter);

    await client.query(
      `INSERT INTO anti_nuke_incident (id, guild_id, trigger_kind, opened_at, stopped_at, last_event_at, closed_at, resolved_at, snapshot_id)
       VALUES ($1, $2, $3, $4, $5, $5, $5, $5, $6)`,
      [id, guildId, incident.trigger, new Date(opened), stopped, snapshot],
    );
    await client.query(
      "INSERT INTO anti_nuke_incident_actor (incident_id, guild_id, actor_id, name, bot, outcome) VALUES ($1, $2, $3, $4, $5, 'roles_removed')",
      [id, guildId, `80000000000000000${index + 1}`, incident.actor.name, incident.actor.bot],
    );

    for (const [kind, count] of incident.items) {
      for (let n = 0; n < count; n += 1) {
        await client.query("INSERT INTO anti_nuke_incident_item (incident_id, guild_id, kind, target_id) VALUES ($1, $2, $3, $4)", [
          id,
          guildId,
          kind,
          `7${index}${n}${kind}`,
        ]);
      }
    }

    for (const [after, code, data] of incident.log) {
      await client.query("INSERT INTO anti_nuke_incident_log (incident_id, guild_id, at, code, data) VALUES ($1, $2, $3, $4, $5)", [
        id,
        guildId,
        new Date(opened + after),
        code,
        JSON.stringify(data),
      ]);
    }

    if (incident.restored) {
      await client.query(
        `INSERT INTO anti_nuke_restore (id, guild_id, incident_id, snapshot_id, full_restore, restore_channels, restore_roles,
           restore_bans, restore_server, status, restored_channels, restored_roles, not_before, created_at, finished_at)
         VALUES (gen_random_uuid(), $1, $2, $3, false, true, true, true, false, 'done', $4, $5, $6, $6, $6)`,
        [guildId, id, snapshot, incident.restored.channels, incident.restored.roles, stopped],
      );
    }
  }
}
