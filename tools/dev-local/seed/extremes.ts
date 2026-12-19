import type { PGlite } from "@electric-sql/pglite";

import { DEV_USERS } from "./shared.ts";

/** One long word with no space to break on, the worst case for a layout. */
const LONG = "Supercalifragilisticexpialidocious".repeat(3).slice(0, 100);

/**
 * Extreme values for layout checks (`DEV_LOCAL_EXTREMES=1 bun run dev:local`): names with no space, emoji, a full set of
 * automations and hundreds of TODOs. Not part of the normal demo data.
 */
export async function seedExtremes(client: PGlite, guildId: string): Promise<void> {
  const owner = DEV_USERS.owner.discordId;

  await client.query("INSERT INTO bot_guild (guild_id, name, owner_id, member_count) VALUES ('1400000000000000002', $1, $2, 2000000000)", [
    `${LONG} 🎮🎮🎮`,
    owner,
  ]);
  await client.query("UPDATE bot_guild SET name = $2 WHERE guild_id = $1", [
    guildId,
    `Uwu Server ${"✨".repeat(12)} ${LONG}`.slice(0, 100),
  ]);

  for (let i = 0; i < 12; i++) {
    await client.query("INSERT INTO guild_role (guild_id, role_id, name, color, position, assignable) VALUES ($1, $2, $3, $4, $5, true)", [
      guildId,
      `16000000000000001${String(i).padStart(2, "0")}`,
      `${LONG}-${i}`.slice(0, 100),
      0x5865f2,
      10 + i,
    ]);
    await client.query("INSERT INTO guild_channel (guild_id, channel_id, name, category, position) VALUES ($1, $2, $3, $4, $5)", [
      guildId,
      `15000000000000001${String(i).padStart(2, "0")}`,
      `${LONG}-${i}`.slice(0, 100),
      LONG.slice(0, 40),
      50 + i,
    ]);
  }

  for (let i = 0; i < 23; i++) {
    const graph = {
      trigger: { kind: "member_join" },
      start: "n1",
      nodes: [
        { id: "n1", type: "action", action: "log", text: `${LONG}${LONG}`.slice(0, 180), next: "n2", x: 340, y: 0 },
        {
          id: "n2",
          type: "action",
          action: "send_message",
          channel_id: "1500000000000000001",
          text: `${LONG} {user} 🎉`,
          next: null,
          x: 700,
          y: 0,
        },
      ],
    };

    await client.query(
      `INSERT INTO automation (id, guild_id, name, enabled, trigger_kind, graph, node_count, created_by, updated_by)
       SELECT gen_random_uuid(), $1, $2, $3, g -> 'trigger' ->> 'kind', g, jsonb_array_length(g -> 'nodes'), $5, $5
       FROM (SELECT automation_clean_graph($1, $4::jsonb) AS g) AS cleaned`,
      [guildId, `${i} ${LONG}`.slice(0, 60), i % 2 === 0, JSON.stringify(graph), owner],
    );
  }

  await client.query(
    `INSERT INTO dev_todo (id, title, description, status, priority, size, deadline, assignee_discord_id, created_by, updated_by, updated_at)
     SELECT gen_random_uuid(), CASE WHEN g % 7 = 0 THEN $1 ELSE 'Task number ' || g || ' with a fairly long title that goes on' END,
            CASE WHEN g % 5 = 0 THEN repeat($1, 4) ELSE NULL END,
            (ARRAY['todo','doing','done'])[1 + g % 3], (ARRAY['low','normal','high','urgent'])[1 + g % 4], (ARRAY['small','medium','xl','xxl'])[1 + g % 4],
            now() + (g - 100 || ' hours')::interval, $2, $2, $2, now() - (g || ' minutes')::interval
     FROM generate_series(1, 500) g`,
    [LONG, owner],
  );

  await client.query(
    `INSERT INTO bug_report (id, guild_id, user_id, area, title, description, steps, app_version, status, created_at)
     VALUES (gen_random_uuid(), $1, '900000000000000001', 'other', $2, $3, $3, '0.6.0', 'open', now())`,
    [guildId, LONG, `${LONG} ${LONG} ${LONG}`],
  );
}
