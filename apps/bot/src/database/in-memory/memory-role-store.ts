import type { RoleGrantStore, RoleJobProgress, RoleJobStore } from "@/domain/roles/role-store.ts";
import type { RoleGrant, RoleJob, RoleJobFailure, RoleJobStatus } from "@/domain/roles/role-types.ts";

const key = (guildId: string, memberId: string, roleId: string) => `${guildId}:${memberId}:${roleId}`;

export class MemoryRoleGrantStore implements RoleGrantStore {
  private readonly grants = new Map<string, RoleGrant>();

  async get(guildId: string, memberId: string, roleId: string): Promise<RoleGrant | null> {
    return this.grants.get(key(guildId, memberId, roleId)) ?? null;
  }

  async ofMember(guildId: string, memberId: string): Promise<readonly RoleGrant[]> {
    return this.byEnd().filter((grant) => grant.guildId === guildId && grant.memberId === memberId);
  }

  async save(grant: RoleGrant): Promise<void> {
    this.grants.set(key(grant.guildId, grant.memberId, grant.roleId), grant);
  }

  async remove(guildId: string, memberId: string, roleId: string): Promise<void> {
    this.grants.delete(key(guildId, memberId, roleId));
  }

  async removeMember(guildId: string, memberId: string): Promise<void> {
    this.drop((grant) => grant.guildId === guildId && grant.memberId === memberId);
  }

  async removeRole(guildId: string, roleId: string): Promise<void> {
    this.drop((grant) => grant.guildId === guildId && grant.roleId === roleId);
  }

  async due(at: Date, limit: number): Promise<readonly RoleGrant[]> {
    return [...this.grants.values()]
      .filter((grant) => grant.nextAttemptAt <= at)
      .sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime())
      .slice(0, limit);
  }

  async pending(guildId: string, limit: number): Promise<Readonly<{ total: number; grants: readonly RoleGrant[] }>> {
    const all = this.byEnd().filter((grant) => grant.guildId === guildId);

    return { total: all.length, grants: all.slice(0, limit) };
  }

  private byEnd(): RoleGrant[] {
    return [...this.grants.values()].sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
  }

  private drop(matches: (grant: RoleGrant) => boolean): void {
    for (const [id, grant] of this.grants) {
      if (matches(grant)) this.grants.delete(id);
    }
  }
}

export class MemoryRoleJobStore implements RoleJobStore {
  private readonly jobs = new Map<string, RoleJob>();

  async start(job: RoleJob): Promise<boolean> {
    if (await this.running(job.guildId)) {
      return false;
    }

    this.jobs.set(job.id, job);

    return true;
  }

  async get(id: string): Promise<RoleJob | null> {
    return this.jobs.get(id) ?? null;
  }

  async running(guildId: string): Promise<RoleJob | null> {
    return [...this.jobs.values()].find((job) => job.guildId === guildId && job.status === "running") ?? null;
  }

  async runnable(limit: number): Promise<readonly RoleJob[]> {
    return [...this.jobs.values()]
      .filter((job) => job.status === "running")
      .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
      .slice(0, limit);
  }

  async progress(id: string, progress: RoleJobProgress): Promise<void> {
    const job = this.jobs.get(id);

    if (job) this.jobs.set(id, { ...job, ...progress });
  }

  async finish(id: string, status: Exclude<RoleJobStatus, "running">, failure: RoleJobFailure | null, at: Date): Promise<RoleJob | null> {
    const job = this.jobs.get(id);

    if (!job || job.status !== "running") {
      return null;
    }

    const finished: RoleJob = { ...job, status, failure, cursor: null, updatedAt: at, finishedAt: at };
    this.jobs.set(id, finished);

    return finished;
  }

  async setMessage(id: string, messageId: string): Promise<void> {
    const job = this.jobs.get(id);

    if (job) this.jobs.set(id, { ...job, messageId });
  }

  async purge(before: Date): Promise<number> {
    let removed = 0;

    for (const [id, job] of this.jobs) {
      if (job.finishedAt && job.finishedAt < before) {
        this.jobs.delete(id);
        removed += 1;
      }
    }

    return removed;
  }
}
