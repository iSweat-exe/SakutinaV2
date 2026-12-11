import "server-only";
import { callGuildFunction } from "../rpc";
import { parsePresence, type Presence } from "./presence-schema";

/** Presence time of the server over the last `days` days (1 to 30). Throws PanelForbiddenError / PanelDataError. */
export const getPresence = (guildId: string, days = 14): Promise<Presence> =>
  callGuildFunction("panel_presence", guildId, { p_days: days }, parsePresence);
