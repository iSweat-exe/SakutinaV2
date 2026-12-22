import { ROLE_JOB_RETENTION_DAYS } from "./role-rules.ts";
import type { RoleGrantService } from "./role-grant-service.ts";
import type { RoleJobStore } from "./role-store.ts";
import type { DirectoryMember, RoleDirectory, RoleJob, RoleJobFailure } from "./role-types.ts";

/** Members read per step, and roles changed per step at most: what one server may cost per tick. */
export const JOB_PAGE_SIZE = 100;
export const JOB_STEP_CHANGES = 20;
/** Servers served by one tick. */
export const JOBS_PER_TICK = 5;
/** A step where Discord only refuses, this many times, ends the operation instead of hammering on. */
const FAILURES_BEFORE_STOP = 10;

export type RoleJobRequest = Readonly<{
  guildId: string;
  roleId: string;
  sourceRoleId: string | null;
  includeBots: boolean;
  durationSeconds: number | null;
  requestedBy: string;
  channelId: string;
}>;

/** "Give this role to everyone (who has that other one)": one at a time per server, resumed where it stopped. */
export class RoleJobService {
  constructor(
    private readonly store: RoleJobStore,
    private readonly grants: RoleGrantService,
    private readonly directory: RoleDirectory,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** `null` when an operation is already running on the server. */
  async start(request: RoleJobRequest): Promise<RoleJob | null> {
    const now = this.clock();
    const job: RoleJob = {
      ...request,
      id: crypto.randomUUID(),
      messageId: null,
      status: "running",
      failure: null,
      cursor: null,
      total: await this.directory.count(request.guildId, request.sourceRoleId, request.includeBots),
      processed: 0,
      added: 0,
      skipped: 0,
      failed: 0,
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
    };

    return (await this.store.start(job)) ? job : null;
  }

  running(guildId: string): Promise<RoleJob | null> {
    return this.store.running(guildId);
  }

  get(id: string): Promise<RoleJob | null> {
    return this.store.get(id);
  }

  runnable(limit = JOBS_PER_TICK): Promise<readonly RoleJob[]> {
    return this.store.runnable(limit);
  }

  setMessage(id: string, messageId: string): Promise<void> {
    return this.store.setMessage(id, messageId);
  }

  /** Stops the server's running operation; the roles already given stay. */
  async cancel(guildId: string): Promise<RoleJob | null> {
    const job = await this.store.running(guildId);

    return job ? this.store.finish(job.id, "cancelled", null, this.clock()) : null;
  }

  purge(now: Date): Promise<number> {
    return this.store.purge(new Date(now.getTime() - ROLE_JOB_RETENTION_DAYS * 86_400_000));
  }

  /** Does one bounded slice of the operation and returns where it now stands. */
  async step(job: RoleJob): Promise<RoleJob> {
    const problem = await this.directory.problem(job.guildId, job.roleId);

    if (problem) {
      return this.stop(job, problem);
    }

    if (job.sourceRoleId && !(await this.directory.roleExists(job.guildId, job.sourceRoleId))) {
      return this.stop(job, "missing_source");
    }

    const page = await this.directory.page(job.guildId, job.cursor, JOB_PAGE_SIZE);
    let { cursor, processed, added, skipped, failed } = job;
    let changes = 0;
    let successes = 0;
    let failures = 0;
    let finished = page !== null && page.length < JOB_PAGE_SIZE;

    for (const member of page ?? []) {
      if (!eligible(job, member)) {
        cursor = member.id;
        continue;
      }

      if (changes >= JOB_STEP_CHANGES || (await this.store.get(job.id))?.status !== "running") {
        finished = false;
        break;
      }

      const result = await this.grants.grant({
        guildId: job.guildId,
        memberId: member.id,
        roleId: job.roleId,
        durationSeconds: job.durationSeconds,
        source: "mass",
        timing: "extend",
        held: member.roleIds.includes(job.roleId),
        reason: "Attribution de masse",
      });

      if (result.status === "failed") {
        failed += 1;
        failures += 1;
        changes += 1;
      } else if (result.status === "granted" && result.added) {
        added += 1;
        successes += 1;
        changes += 1;
      } else {
        skipped += 1;
      }

      processed += 1;
      cursor = member.id;
    }

    // Also when nothing could be read: the date moves, so this server does not stay first in line.
    await this.store.progress(job.id, { cursor, processed, added, skipped, failed, updatedAt: this.clock() });

    if (failures >= FAILURES_BEFORE_STOP && successes === 0) {
      return this.stop(job, "discord");
    }

    if (finished) {
      await this.store.finish(job.id, "done", null, this.clock());
    }

    return (await this.store.get(job.id)) ?? job;
  }

  private async stop(job: RoleJob, failure: RoleJobFailure): Promise<RoleJob> {
    await this.store.finish(job.id, "failed", failure, this.clock());

    return (await this.store.get(job.id)) ?? job;
  }
}

function eligible(job: Pick<RoleJob, "includeBots" | "sourceRoleId">, member: DirectoryMember): boolean {
  return (job.includeBots || !member.bot) && (job.sourceRoleId === null || member.roleIds.includes(job.sourceRoleId));
}
