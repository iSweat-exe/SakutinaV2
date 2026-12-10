import "server-only";
import { callGuildFunction } from "../rpc";
import { parseProgress, type Progress, type ProgressSettings } from "./progress-schema";

/**
 * The XP and level settings of one server, with the signed-in user's session. Throws PanelForbiddenError /
 * PanelDataError. A write is checked by the database (the caller manages the server, every value in range) and logged
 * in the audit trail with its author; it returns the whole page as it is now. Level rewards come from the reserve,
 * within a daily budget: no coin is ever created.
 */
export const getProgress = (guildId: string): Promise<Progress> => callGuildFunction("panel_progress", guildId, {}, parseProgress);

export const setProgress = (guildId: string, change: ProgressSettings): Promise<Progress> =>
  callGuildFunction(
    "panel_set_progress",
    guildId,
    {
      p_enabled: change.enabled,
      p_message_xp: change.messageXp,
      p_message_cooldown_seconds: change.messageCooldownSeconds,
      p_voice_xp: change.voiceXp,
      p_reaction_xp: change.reactionXp,
      p_decay_percent: change.decayPercent,
      p_daily_xp_cap: change.dailyXpCap,
      p_level_reward_bp: change.levelRewardBp,
      p_level_reward_min: change.levelRewardMin,
      p_level_reward_max: change.levelRewardMax,
      p_reward_budget_permille: change.rewardBudgetPermille,
      p_announce_level_up: change.announceLevelUp,
    },
    parseProgress,
  );
