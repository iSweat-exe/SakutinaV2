import { DAILY_COOLDOWN_MS, WORK_COOLDOWN_MS } from "@/domain/economy/economy-rules.ts";
import type { Handlers } from "./context.ts";
import { summaryOf } from "./professions/summary.ts";

/** Account overview and the two salaries: `economy.daily` / `economy.work`, exactly what `/economy daily` and `/economy work` call. */
export const accountHandlers: Pick<Handlers, "overview" | "daily" | "work"> = {
  async overview({ deps, guildId, memberId, now }) {
    const [account, professions, level] = await Promise.all([
      deps.economy.getAccount(guildId, memberId),
      deps.professions.overview(guildId, memberId),
      deps.level(guildId, memberId).catch(() => null),
    ]);

    return {
      now: now.getTime(),
      level,
      daily: {
        readyAt: account.lastDailyAt ? account.lastDailyAt.getTime() + DAILY_COOLDOWN_MS : 0,
        streak: account.dailyStreak,
      },
      work: { readyAt: account.lastWorkAt ? account.lastWorkAt.getTime() + WORK_COOLDOWN_MS : 0 },
      professions: professions.map((status) => summaryOf(status, deps.texts)),
    };
  },

  async daily({ deps, guildId, memberId, settings, key, now }, action) {
    const result = await deps.economy.daily(guildId, memberId, key("daily", action.requestId), settings.salaryBudgetPermille);

    if (result.replayed) {
      return { amount: 0, streak: null, nextAt: now.getTime() + DAILY_COOLDOWN_MS, replayed: true };
    }

    return {
      amount: result.entry.amount,
      streak: result.account.dailyStreak,
      nextAt: now.getTime() + DAILY_COOLDOWN_MS,
      replayed: false,
    };
  },

  async work({ deps, guildId, memberId, settings, key, now }, action) {
    const result = await deps.economy.work(guildId, memberId, key("work", action.requestId), settings.salaryBudgetPermille);

    return {
      amount: result.replayed ? 0 : result.entry.amount,
      streak: null,
      nextAt: now.getTime() + WORK_COOLDOWN_MS,
      replayed: result.replayed,
    };
  },
};
