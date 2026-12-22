import type { PGlite } from "@electric-sql/pglite";

import { catalogEntries } from "../../../apps/bot/src/domain/progress/catalog.ts";
import { jobCatalogEntries } from "../../../apps/bot/src/domain/progress/jobs.ts";
import { questCatalogEntries } from "../../../apps/bot/src/domain/progress/quests.ts";
import { DEV_USERS } from "./shared.ts";

/** Member side: the catalogue the bot publishes, and Mika's own quests, achievements and job. */
export async function seedProgress(client: PGlite, guildId: string): Promise<void> {
  const me = DEV_USERS.owner.discordId;
  const catalog = [...catalogEntries(), ...jobCatalogEntries(), ...questCatalogEntries()];

  for (const entry of catalog) {
    await client.query("INSERT INTO catalog_entry (kind, id, sort, data) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [
      entry.kind,
      entry.id,
      entry.sort,
      JSON.stringify(entry.data),
    ]);
  }

  await client.query(
    `INSERT INTO progress_features (guild_id, quests_enabled, jobs_enabled) VALUES ($1, true, true)
     ON CONFLICT (guild_id) DO UPDATE SET quests_enabled = true, jobs_enabled = true`,
    [guildId],
  );
  await client.query(
    `INSERT INTO achievement_unlock (guild_id, member_id, achievement_id, unlocked_at)
     VALUES ($1, $2, 'first_words', now() - interval '40 days'), ($1, $2, 'chatterbox', now() - interval '12 days'),
            ($1, $2, 'first_hour', now() - interval '3 days') ON CONFLICT DO NOTHING`,
    [guildId, me],
  );
  await client.query(
    "INSERT INTO member_stat (guild_id, member_id, metric, value) VALUES ($1, $2, 'messages', 640), ($1, $2, 'voice_minutes', 310) ON CONFLICT DO NOTHING",
    [guildId, me],
  );

  const quests = questCatalogEntries();
  for (const period of ["daily", "weekly"] as const) {
    const picked = quests.filter((quest) => quest.data.period === period).slice(0, 3);
    for (const [index, quest] of picked.entries()) {
      const goal = Number(quest.data.goal);
      const progress = index === 0 ? goal : Math.floor(goal / (index + 1.5));
      await client.query(
        `INSERT INTO member_quest (guild_id, member_id, period, period_start, quest_id, goal, progress, done_at)
         VALUES ($1, $2, $3, date_trunc($4, now() AT TIME ZONE 'Europe/Paris')::date, $5, $6, $7, ${progress >= goal ? "now()" : "NULL"})`,
        [guildId, me, period, period === "daily" ? "day" : "week", quest.id, goal, progress],
      );
    }
  }
  const community = quests.find((quest) => quest.data.period === "community");
  if (community) {
    await client.query(
      `INSERT INTO community_quest (guild_id, week_start, quest_id, goal, progress)
       VALUES ($1, date_trunc('week', now() AT TIME ZONE 'Europe/Paris')::date, $2, 5000, 3120)`,
      [guildId, community.id],
    );
    await client.query(
      `INSERT INTO community_contribution (guild_id, week_start, member_id, amount)
       VALUES ($1, date_trunc('week', now() AT TIME ZONE 'Europe/Paris')::date, $2, 214)`,
      [guildId, me],
    );
  }
  await client.query("INSERT INTO member_job (guild_id, member_id, job_id, level, progress) VALUES ($1, $2, 'speaker', 6, 140)", [
    guildId,
    me,
  ]);
  await client.query(
    "INSERT INTO member_job_choice (guild_id, member_id, job_id, chosen_at) VALUES ($1, $2, 'speaker', now() - interval '5 days') ON CONFLICT DO NOTHING",
    [guildId, me],
  );
}
