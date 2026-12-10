import "server-only";
import { callGuildFunction } from "../rpc";
import { parseMyQuests, parseQuests, type MyQuests, type Quests } from "./quests-schema";

/**
 * The community quest of the week, what community quests added to the reserve and the cap, for administrators.
 * Throws PanelForbiddenError / PanelDataError. Reads cookies: call it behind <Suspense>.
 */
export const getQuests = (guildId: string): Promise<Quests> => callGuildFunction("panel_quests", guildId, {}, parseQuests);

/** The signed-in member's own daily and weekly quests, and their share in the community quest. */
export const getMyQuests = (guildId: string): Promise<MyQuests> => callGuildFunction("panel_my_quests", guildId, {}, parseMyQuests);
