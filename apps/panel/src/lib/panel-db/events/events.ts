import "server-only";
import { callGuildFunction } from "../rpc";
import { parseRandomEvents, type RandomEvents } from "./events-schema";

/**
 * The random events of one server (coin and XP drops, math challenges, hangman), with the signed-in user's session.
 * Throws PanelForbiddenError / PanelDataError. A write is checked by the database (the caller manages the server, the
 * channel is one the bot can use, an enabled tool needs its channel and a kind, every value in range) and logged in the
 * audit trail with its author; it returns the whole page as it is now. Coins come from the daily salary budget.
 */
export const getRandomEvents = (guildId: string): Promise<RandomEvents> =>
  callGuildFunction("panel_random_events", guildId, {}, parseRandomEvents);

export type RandomEventsChange = Pick<RandomEvents, "enabled" | "channelId" | "intervalMinutes" | "kinds" | "moneyReward" | "xpReward">;

export const setRandomEvents = (guildId: string, change: RandomEventsChange): Promise<RandomEvents> =>
  callGuildFunction(
    "panel_set_random_events",
    guildId,
    {
      p_enabled: change.enabled,
      p_interval_minutes: change.intervalMinutes,
      p_kinds: [...change.kinds],
      p_money_reward: change.moneyReward,
      p_xp_reward: change.xpReward,
      ...(change.channelId ? { p_channel_id: change.channelId } : {}),
    },
    parseRandomEvents,
  );
