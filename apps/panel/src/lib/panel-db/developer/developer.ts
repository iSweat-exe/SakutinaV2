import "server-only";
import { PanelDataError, PanelForbiddenError } from "../errors";
import { callPanelFunction } from "../rpc";
import { parseDevOverview, type DevOverview } from "./developer-schema";

export type DeveloperAccess = Readonly<{ state: "granted" | "denied" | "unavailable" }>;

/**
 * Whether the signed-in user is one of the bot's developers (the Discord application's team), from the database's
 * `panel_is_developer`. Never throws. Reads cookies: call it behind <Suspense>.
 */
export async function getDeveloperAccess(): Promise<DeveloperAccess> {
  try {
    const developer = await callPanelFunction("panel_is_developer", {}, (value) => (typeof value === "boolean" ? value : null));

    return { state: developer ? "granted" : "denied" };
  } catch (error) {
    return { state: error instanceof PanelForbiddenError ? "denied" : error instanceof PanelDataError ? "unavailable" : "unavailable" };
  }
}

/** The bot as a whole, all servers together. Throws PanelForbiddenError / PanelDataError. */
export const getDevOverview = (): Promise<DevOverview> => callPanelFunction("panel_dev_overview", {}, parseDevOverview);
