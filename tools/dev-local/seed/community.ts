import type { PGlite } from "@electric-sql/pglite";

import { catalogEntries } from "../../../apps/bot/src/domain/progress/catalog.ts";
import { jobCatalogEntries, JOBS } from "../../../apps/bot/src/domain/progress/jobs.ts";

import { memberId } from "./shared.ts";

const GAMES = [
  ["playing", "Geometry Dash"],
  ["listening", "Spotify"],
  ["playing", "VALORANT"],
  ["playing", "Rocket League"],
  ["playing", "Hollow Knight: Silksong"],
] as const;

/** Invites, presence, the achievement and job catalogues with a few unlocks and workers. */
export async function seedCommunity(client: PGlite, guildId: string): Promise<void> {
  // [inviter, arrivals, of which left]; a null inviter is an arrival with no identifiable invite.
  const invites = [
    [0, 21, 3],
    [1, 13, 2],
    [2, 7, 0],
    [3, 5, 2],
    [4, 2, 0],
    [null, 6, 0],
  ] as const;
  let joiner = 0;
  for (const [inviter, joined, left] of invites) {
    for (let i = 0; i < joined; i++) {
      await client.query("INSERT INTO invite_join (guild_id, member_id, inviter_id, left_at) VALUES ($1, $2, $3, $4)", [
        guildId,
        `invited-${joiner++}`,
        inviter === null ? null : memberId(inviter),
        i < left ? new Date() : null,
      ]);
    }
  }

  for (let day = 0; day < 14; day++) {
    for (let member = 0; member < 12; member++) {
      const statuses = [
        ["online", 1800 + ((day * 7 + member * 13) % 9) * 600],
        ["idle", ((day + member) % 5) * 500],
        ["dnd", ((day * 3 + member) % 4) * 700],
      ] as const;
      for (const [status, seconds] of statuses) {
        await client.query(
          "INSERT INTO presence_status_daily (guild_id, member_id, day, status, seconds) VALUES ($1, $2, current_date - $3::integer, $4, $5) ON CONFLICT DO NOTHING",
          [guildId, memberId(member), day, status, seconds],
        );
      }
      const [kind, name] = GAMES[(day + member) % GAMES.length]!;
      await client.query(
        "INSERT INTO presence_game_daily (guild_id, member_id, day, kind, name, seconds) VALUES ($1, $2, current_date - $3::integer, $4, $5, $6) ON CONFLICT DO NOTHING",
        [guildId, memberId(member), day, kind, name, 900 + (member % 4) * 600],
      );
    }
  }

  for (const entry of [...catalogEntries(), ...jobCatalogEntries()]) {
    await client.query("INSERT INTO catalog_entry (kind, id, sort, data) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [
      entry.kind,
      entry.id,
      entry.sort,
      JSON.stringify(entry.data),
    ]);
  }
  for (const [index, achievement] of catalogEntries().entries()) {
    const holders = Math.max(1, 60 - index * 4);
    for (let member = 0; member < holders; member++) {
      await client.query(
        "INSERT INTO achievement_unlock (guild_id, member_id, achievement_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        [guildId, memberId(member), achievement.id],
      );
    }
  }
  for (let member = 0; member < 24; member++) {
    const job = JOBS[member % JOBS.length]!;
    await client.query("INSERT INTO member_job_choice (guild_id, member_id, job_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
      guildId,
      memberId(member),
      job.id,
    ]);
    await client.query("INSERT INTO member_job (guild_id, member_id, job_id, level) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [
      guildId,
      memberId(member),
      job.id,
      (member * 3) % 21,
    ]);
  }
}
