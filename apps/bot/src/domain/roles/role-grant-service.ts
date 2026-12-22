import { createKeyedQueue } from "@/shared/keyed-queue.ts";
import { forEachConcurrent } from "@/shared/concurrency.ts";
import { ABANDON_GRANT_AFTER_MS, retryDelayMs } from "./role-rules.ts";
import type { RoleGrantStore } from "./role-store.ts";
import type { MemberRolePort, RoleChange, RoleGrant, RoleGrantSource } from "./role-types.ts";

export type GrantRequest = Readonly<{
  guildId: string;
  memberId: string;
  roleId: string;
  /** `null`: permanent. */
  durationSeconds: number | null;
  source: RoleGrantSource;
  reason: string;
  /**
   * What an end already planned becomes: `set` replaces it, `extend` keeps the later of the two, `stack` adds the time
   * to what remains.
   */
  timing?: "set" | "extend" | "stack";
  /** Whether the member holds the role, when the caller has just read it. */
  held?: boolean;
}>;

export type GrantResult =
  /** `added`: the member did not hold the role before. */
  | Readonly<{ status: "granted"; expiresAt: Date | null; added: boolean }>
  /** A temporary grant on top of a permanent role would end up taking it away: nothing is done. */
  | Readonly<{ status: "already_permanent" }>
  | Readonly<{ status: "gone" }>
  | Readonly<{ status: "failed" }>;

/** How many expired roles one pass handles, all servers together, and how many at a time. */
export const EXPIRY_BATCH = 100;
const EXPIRY_CONCURRENCY = 4;

/** Roles given for a while, whatever gave them: one table, one expiry pass. */
export class RoleGrantService {
  private readonly lock = createKeyedQueue();

  constructor(
    private readonly store: RoleGrantStore,
    private readonly port: MemberRolePort,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  grant(request: GrantRequest): Promise<GrantResult> {
    return this.lock(key(request.guildId, request.memberId), () => this.grantLocked(request));
  }

  /** Takes the role away now and forgets its planned end. */
  revoke(guildId: string, memberId: string, roleId: string, reason: string): Promise<RoleChange> {
    return this.lock(key(guildId, memberId), async () => {
      const change = await this.removeRole(guildId, memberId, roleId, reason);

      if (change !== "failed") {
        await this.store.remove(guildId, memberId, roleId);
      }

      return change;
    });
  }

  ofMember(guildId: string, memberId: string): Promise<readonly RoleGrant[]> {
    return this.store.ofMember(guildId, memberId);
  }

  pending(guildId: string, limit: number) {
    return this.store.pending(guildId, limit);
  }

  memberLeft(guildId: string, memberId: string): Promise<void> {
    return this.store.removeMember(guildId, memberId);
  }

  /**
   * Roles taken from a member by someone else: their planned end goes with them, so a role given again later by hand is
   * not taken away by a forgotten timer. Discord is asked again, the role may already be back.
   */
  async rolesRemoved(guildId: string, memberId: string, roleIds: readonly string[]): Promise<void> {
    const grants = await this.store.ofMember(guildId, memberId);

    for (const grant of grants.filter((entry) => roleIds.includes(entry.roleId))) {
      await this.lock(key(guildId, memberId), async () => {
        if ((await this.port.holds(guildId, memberId, grant.roleId, { fresh: true })) === false) {
          await this.store.remove(guildId, memberId, grant.roleId);
        }
      });
    }
  }

  /**
   * `/me forget`: what the member chose (menus, shop) is taken back and erased. What the staff gave for a while, or what
   * Discord refuses to take back now, stays until it ends: erasing it would turn a temporary role permanent.
   */
  async forget(guildId: string, memberId: string): Promise<void> {
    for (const grant of await this.store.ofMember(guildId, memberId)) {
      if (grant.source === "menu" || grant.source === "shop") {
        await this.revoke(guildId, memberId, grant.roleId, "Effacement des données");
      }
    }
  }

  /** Removes the roles whose time is up; what Discord refuses is tried again later. Returns how many grants are closed. */
  async expire(limit = EXPIRY_BATCH): Promise<number> {
    const due = await this.store.due(this.clock(), limit);
    let closed = 0;

    await forEachConcurrent(due, EXPIRY_CONCURRENCY, (entry) =>
      this.lock(key(entry.guildId, entry.memberId), async () => {
        // Read again under the lock: the role may have been extended since the list was built.
        const grant = await this.store.get(entry.guildId, entry.memberId, entry.roleId);
        const now = this.clock();

        if (!grant || grant.nextAttemptAt > now) {
          return;
        }

        const change = await this.removeRole(grant.guildId, grant.memberId, grant.roleId, "Rôle temporaire arrivé à échéance");

        if (change !== "failed" || now.getTime() - grant.expiresAt.getTime() > ABANDON_GRANT_AFTER_MS) {
          await this.store.remove(grant.guildId, grant.memberId, grant.roleId);
          closed += 1;
          return;
        }

        const attempts = grant.attempts + 1;
        await this.store.save({ ...grant, attempts, nextAttemptAt: new Date(now.getTime() + retryDelayMs(attempts)) });
      }),
    );

    return closed;
  }

  private async grantLocked(request: GrantRequest): Promise<GrantResult> {
    const { guildId, memberId, roleId, durationSeconds, source, reason, timing = "set" } = request;
    const held = request.held ?? (await this.port.holds(guildId, memberId, roleId, { fresh: source !== "mass" }));

    if (held === null) {
      return { status: "gone" };
    }

    const existing = await this.store.get(guildId, memberId, roleId);

    if (durationSeconds === null) {
      if (!held) {
        const change = await this.addRole(guildId, memberId, roleId, reason);

        if (change !== "ok") {
          return change === "gone" ? { status: "gone" } : { status: "failed" };
        }
      }

      if (existing) {
        await this.store.remove(guildId, memberId, roleId);
      }

      return { status: "granted", expiresAt: null, added: !held };
    }

    if (held && !existing) {
      return { status: "already_permanent" };
    }

    const now = this.clock();
    const current = existing && existing.expiresAt > now ? existing.expiresAt.getTime() : null;
    const base = timing === "stack" && current !== null ? current : now.getTime();
    let expiresAt = new Date(base + durationSeconds * 1000);
    let from = source;

    if (timing === "extend" && existing && current !== null && current > expiresAt.getTime()) {
      expiresAt = existing.expiresAt;
      from = existing.source;
    }

    // Written before the role: a crash between the two must never leave a permanent role behind.
    await this.store.save({
      guildId,
      memberId,
      roleId,
      source: from,
      expiresAt,
      nextAttemptAt: expiresAt,
      attempts: 0,
      createdAt: existing?.createdAt ?? now,
    });

    if (!held) {
      const change = await this.addRole(guildId, memberId, roleId, reason);

      if (change !== "ok") {
        // A lost answer is not a refusal: the planned end stays unless the member is seen without the role.
        const now = change === "gone" ? false : await this.port.holds(guildId, memberId, roleId, { fresh: true }).catch(() => undefined);

        if (now === undefined) {
          return { status: "failed" };
        }

        if (!now) {
          await (existing ? this.store.save(existing) : this.store.remove(guildId, memberId, roleId));

          return change === "gone" ? { status: "gone" } : { status: "failed" };
        }
      }
    }

    return { status: "granted", expiresAt, added: !held };
  }

  private addRole(guildId: string, memberId: string, roleId: string, reason: string): Promise<RoleChange> {
    return this.port.add(guildId, memberId, roleId, reason).catch((): RoleChange => "failed");
  }

  private removeRole(guildId: string, memberId: string, roleId: string, reason: string): Promise<RoleChange> {
    return this.port.remove(guildId, memberId, roleId, reason).catch((): RoleChange => "failed");
  }
}

const key = (guildId: string, memberId: string) => `${guildId}:${memberId}`;
