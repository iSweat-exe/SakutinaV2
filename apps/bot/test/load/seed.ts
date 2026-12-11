import type { World } from "./world.ts";

export type SeedPlan = Readonly<{ guilds: number; membersPerGuild: number; wallet?: number; days?: number }>;

export const guildName = (index: number) => `guild-${index}`;
export const memberName = (index: number) => `${100_000 + index}`;

/**
 * Creates the guilds' treasuries and funded accounts straight in SQL (one statement per table), turns the
 * progression on and gives every member a few days of activity so stats and leaderboards have rows to read.
 */
export async function seedWorld(world: World, plan: SeedPlan): Promise<void> {
  const { admin } = world;
  const wallet = plan.wallet ?? 50_000;

  for (let g = 0; g < plan.guilds; g += 1) {
    const guild = guildName(g);
    await admin`INSERT INTO guild_treasury (guild_id) VALUES (${guild}) ON CONFLICT DO NOTHING`;
    await admin`INSERT INTO casino_fund (guild_id) VALUES (${guild}) ON CONFLICT DO NOTHING`;
    await admin`INSERT INTO progress_settings (guild_id, enabled) VALUES (${guild}, true) ON CONFLICT (guild_id) DO UPDATE SET enabled = true`;
    await admin`
      INSERT INTO economy_account (guild_id, member_id, wallet, bank)
      SELECT ${guild}, (100000 + n)::text, ${wallet}, ${wallet}
      FROM generate_series(0, ${plan.membersPerGuild - 1}) AS n
      ON CONFLICT DO NOTHING`;
    await admin`
      INSERT INTO activity_daily (guild_id, member_id, day, messages, voice_seconds)
      SELECT ${guild}, (100000 + n)::text, (current_date - d), (n % 40) + 1, (n % 7) * 600
      FROM generate_series(0, ${plan.membersPerGuild - 1}) AS n, generate_series(0, ${(plan.days ?? 7) - 1}) AS d
      ON CONFLICT DO NOTHING`;
    await admin`
      INSERT INTO activity_channel_daily (guild_id, member_id, channel_id, day, messages, voice_seconds)
      SELECT ${guild}, (100000 + n)::text, 'channel-' || (n % 8), (current_date - d), (n % 20) + 1, 0
      FROM generate_series(0, ${plan.membersPerGuild - 1}) AS n, generate_series(0, ${(plan.days ?? 7) - 1}) AS d
      ON CONFLICT DO NOTHING`;
  }
}
