import type { Client } from "discord.js";

import { refreshRoleJob } from "@/discord/roles/role-job-panels.ts";
import { JOBS_PER_TICK, type RoleJobService } from "@/domain/roles/role-job-service.ts";
import { logger } from "@/shared/logger.ts";

/**
 * One tick: a slice of up to `JOBS_PER_TICK` operations, each on its own server (there is at most one per server). A
 * slice still running is not started again, and does not hold the others back.
 */
export function createMassRoleRunner(client: Client, jobs: RoleJobService): () => Promise<void> {
  const busy = new Set<string>();

  return async () => {
    if (!client.isReady() || busy.size >= JOBS_PER_TICK) {
      return;
    }

    const started: Promise<void>[] = [];

    for (const job of await jobs.runnable(JOBS_PER_TICK)) {
      if (busy.has(job.id) || busy.size >= JOBS_PER_TICK) {
        continue;
      }

      busy.add(job.id);
      started.push(
        jobs
          .step(job)
          .then((next) => refreshRoleJob(client, next))
          .catch((error: unknown) => {
            logger.warn("Mass role step failed", { guildId: job.guildId, error: error instanceof Error ? error.message : String(error) });
          })
          .finally(() => void busy.delete(job.id)),
      );
    }

    await Promise.all(started);
  };
}
