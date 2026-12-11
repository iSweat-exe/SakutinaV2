import "server-only";
import { callGuildFunction } from "../rpc";
import {
  parseAchievementBoard,
  parseMyAchievements,
  parseProgressFeatures,
  type AchievementBoard,
  type MemberAchievement,
  type ProgressFeatures,
} from "./achievements-schema";

/**
 * The achievements of one server with how many members have each (administrators). Throws PanelForbiddenError /
 * PanelDataError. Reads cookies: call it behind <Suspense>.
 */
export const getAchievements = (guildId: string): Promise<AchievementBoard<MemberAchievement>> =>
  callGuildFunction("panel_achievements", guildId, {}, parseAchievementBoard);

/** The signed-in member's own view: their progress, and the share of the server that has each achievement. Secret ones stay hidden until unlocked. */
export const getMyAchievements = (guildId: string): Promise<AchievementBoard<MemberAchievement>> =>
  callGuildFunction("panel_my_achievements", guildId, {}, parseMyAchievements);

/** The announce channel (where the bot celebrates achievements) and the channels it may pick from. */
export const getProgressFeatures = (guildId: string): Promise<ProgressFeatures> =>
  callGuildFunction("panel_progress_features", guildId, {}, parseProgressFeatures);

/**
 * Changes some of the shared settings: only the keys given are written. The database validates each one (known channel,
 * known time zone, basis points in range) and logs the change with its author.
 */
export const setProgressFeatures = (
  guildId: string,
  change: Readonly<{
    announceChannelId?: string | null;
    questsEnabled?: boolean;
    timezone?: string;
    communityMintBp?: number;
    jobsEnabled?: boolean;
    jobSwitchHours?: number;
  }>,
): Promise<ProgressFeatures> =>
  callGuildFunction(
    "panel_set_progress_features",
    guildId,
    {
      p_settings: {
        ...(change.announceChannelId !== undefined ? { announce_channel_id: change.announceChannelId } : {}),
        ...(change.questsEnabled !== undefined ? { quests_enabled: change.questsEnabled } : {}),
        ...(change.timezone !== undefined ? { timezone: change.timezone } : {}),
        ...(change.communityMintBp !== undefined ? { community_mint_bp: change.communityMintBp } : {}),
        ...(change.jobsEnabled !== undefined ? { jobs_enabled: change.jobsEnabled } : {}),
        ...(change.jobSwitchHours !== undefined ? { job_switch_hours: change.jobSwitchHours } : {}),
      },
    },
    parseProgressFeatures,
  );

/** Sets the announce channel (`null` clears it). */
export const setAnnounceChannel = (guildId: string, channelId: string | null): Promise<ProgressFeatures> =>
  setProgressFeatures(guildId, { announceChannelId: channelId });
