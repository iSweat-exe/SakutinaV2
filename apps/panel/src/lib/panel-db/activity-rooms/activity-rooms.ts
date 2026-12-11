import "server-only";
import { parseActivityRooms, type ActivityRooms } from "./activity-rooms-schema";
import { callGuildFunction } from "../rpc";

/** Calls `panel_activity_rooms` with the user's session. Throws PanelForbiddenError / PanelDataError. */
export function getActivityRooms(guildId: string): Promise<ActivityRooms> {
  return callGuildFunction("panel_activity_rooms", guildId, {}, parseActivityRooms);
}
