import "server-only";
import { PanelDataError, PanelForbiddenError } from "../errors";
import { callPanelFunction } from "../rpc";
import {
  parseDevCommands,
  parseDevDatabase,
  parseDevErrors,
  parseDevGrowth,
  parseDevGuilds,
  parseDevJobs,
  parseDevShards,
  parseDevUptime,
} from "./telemetry-schema";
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

export const getDevErrors = () => callPanelFunction("panel_dev_errors", {}, parseDevErrors);
export const getDevCommands = () => callPanelFunction("panel_dev_commands", {}, parseDevCommands);
export const getDevJobs = () => callPanelFunction("panel_dev_jobs", {}, parseDevJobs);
export const getDevShards = () => callPanelFunction("panel_dev_shards", {}, parseDevShards);
export const getDevUptime = () => callPanelFunction("panel_dev_uptime", {}, parseDevUptime);
export const getDevDatabase = () => callPanelFunction("panel_dev_database", {}, parseDevDatabase);
export const getDevGrowth = () => callPanelFunction("panel_dev_growth", {}, parseDevGrowth);
export const getDevGuilds = () => callPanelFunction("panel_dev_guilds", {}, parseDevGuilds);
