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
export const getProgressFeatures = (guildId: string): Promise<ProgressFeatures> => callGuildFunction("panel_progress_features", guildId, {}, parseProgressFeatures);

/** Sets the announce channel (`null` clears it). The database checks the channel is known and logs the change with its author. */
export const setAnnounceChannel = (guildId: string, channelId: string | null): Promise<ProgressFeatures> =>
  callGuildFunction("panel_set_progress_features", guildId, { p_settings: { announce_channel_id: channelId } }, parseProgressFeatures);
