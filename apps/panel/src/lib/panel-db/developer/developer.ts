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
import { parseBugReports, type BugReports } from "./bugs-schema";
import { parseDevVerifications } from "./verifications-schema";
import { parseTodos, type TodoPriority, type TodoSize, type TodoStatus, type Todos } from "./todos-schema";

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
export const getDevVerifications = () => callPanelFunction("panel_dev_verifications", {}, parseDevVerifications);
export const getDevDatabase = () => callPanelFunction("panel_dev_database", {}, parseDevDatabase);
export const getDevGrowth = () => callPanelFunction("panel_dev_growth", {}, parseDevGrowth);
export const getDevGuilds = () => callPanelFunction("panel_dev_guilds", {}, parseDevGuilds);

/** The reports sent with `/bug report`, newest open first (200 at most). */
export const getDevBugs = (): Promise<BugReports> => callPanelFunction("panel_dev_bugs", {}, parseBugReports);

/** Opens or resolves a report; returns the updated list. */
export const setDevBugStatus = (id: string, status: "open" | "resolved"): Promise<BugReports> =>
  callPanelFunction("panel_dev_set_bug_status", { p_id: id, p_status: status }, parseBugReports);

/** The developers' task list. */
export const getDevTodos = (): Promise<Todos> => callPanelFunction("panel_dev_todos", {}, parseTodos);

/** Creates a task (no `id`) or changes one (`undefined` = unchanged); returns the updated list. */
export const saveDevTodo = (task: {
  id?: string;
  title?: string;
  description?: string;
  status?: TodoStatus;
  priority?: TodoPriority;
  size?: TodoSize;
  /** Discord id of a developer of the bot; empty string clears the assignee. */
  assigneeDiscordId?: string;
  /** ISO date; `null` removes the deadline. */
  deadline?: string | null;
  dependsOn?: ReadonlyArray<string>;
}): Promise<Todos> =>
  callPanelFunction(
    "panel_dev_set_todo",
    {
      ...(task.id === undefined ? {} : { p_id: task.id }),
      ...(task.title === undefined ? {} : { p_title: task.title }),
      ...(task.description === undefined ? {} : { p_description: task.description }),
      ...(task.status === undefined ? {} : { p_status: task.status }),
      ...(task.priority === undefined ? {} : { p_priority: task.priority }),
      ...(task.size === undefined ? {} : { p_size: task.size }),
      ...(task.assigneeDiscordId === undefined ? {} : { p_assignee_discord_id: task.assigneeDiscordId }),
      ...(task.deadline === undefined ? {} : task.deadline === null ? { p_clear_deadline: true } : { p_deadline: task.deadline }),
      ...(task.dependsOn === undefined ? {} : { p_depends_on: task.dependsOn }),
    },
    parseTodos,
  );

/** Deletes a task; returns the updated list. */
export const deleteDevTodo = (id: string): Promise<Todos> =>
  callPanelFunction("panel_dev_set_todo", { p_id: id, p_action: "delete" }, parseTodos);
