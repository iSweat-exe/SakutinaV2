import "server-only";
import { callGuildFunction } from "../rpc";
import { parseJobs, parseMyJobs, type JobStats, type MyJobs } from "./jobs-schema";

/** The job catalogue (20 levels each) with how many members practise and have mastered each, for administrators. Reads cookies: call it behind <Suspense>. */
export const getJobs = (guildId: string): Promise<readonly JobStats[]> => callGuildFunction("panel_jobs", guildId, {}, parseJobs);

/** The signed-in member's own jobs: the one they practise, their level in each, and when they may switch. */
export const getMyJobs = (guildId: string): Promise<MyJobs> => callGuildFunction("panel_my_jobs", guildId, {}, parseMyJobs);
