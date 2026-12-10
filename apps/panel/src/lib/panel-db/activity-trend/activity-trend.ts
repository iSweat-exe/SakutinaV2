import "server-only";
import { parseActivityTrend, type ActivityTrend, type TrendPeriod } from "./activity-trend-schema";
import { callGuildFunction } from "../rpc";

/** Activité d'un serveur sur 24 h, 7 j ou 30 j. Lève PanelForbiddenError / PanelDataError. */
export function getActivityTrend(guildId: string, days: TrendPeriod): Promise<ActivityTrend> {
  return callGuildFunction("panel_activity_trend", guildId, { p_days: days }, parseActivityTrend);
}
