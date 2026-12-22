import type { RoleGrant, RoleJob, RoleJobFailure, RoleJobStatus } from "./role-types.ts";

export interface RoleGrantStore {
  get(guildId: string, memberId: string, roleId: string): Promise<RoleGrant | null>;
  ofMember(guildId: string, memberId: string): Promise<readonly RoleGrant[]>;
  /** Creates or replaces the grant of this member for this role. */
  save(grant: RoleGrant): Promise<void>;
  remove(guildId: string, memberId: string, roleId: string): Promise<void>;
  /** Every grant of the member on the server (they left: Discord dropped the roles). */
  removeMember(guildId: string, memberId: string): Promise<void>;
  /** Every grant of a deleted role. */
  removeRole(guildId: string, roleId: string): Promise<void>;
  /** Grants whose next attempt is due, oldest first, all servers together. */
  due(at: Date, limit: number): Promise<readonly RoleGrant[]>;
  /** The server's temporary roles, the next to end first. */
  pending(guildId: string, limit: number): Promise<Readonly<{ total: number; grants: readonly RoleGrant[] }>>;
}

export type RoleJobProgress = Readonly<{
  cursor: string | null;
  processed: number;
  added: number;
  skipped: number;
  failed: number;
  updatedAt: Date;
}>;

export interface RoleJobStore {
  /** `false` when the server already has a running operation. */
  start(job: RoleJob): Promise<boolean>;
  get(id: string): Promise<RoleJob | null>;
  running(guildId: string): Promise<RoleJob | null>;
  /** Running operations, the one waiting longest first. */
  runnable(limit: number): Promise<readonly RoleJob[]>;
  /** Saved even if the operation was cancelled meanwhile: what was done was done. */
  progress(id: string, progress: RoleJobProgress): Promise<void>;
  /** Ends a running operation; `null` if it was not running any more. */
  finish(id: string, status: Exclude<RoleJobStatus, "running">, failure: RoleJobFailure | null, at: Date): Promise<RoleJob | null>;
  setMessage(id: string, messageId: string): Promise<void>;
  /** Removes the operations finished before `before`. */
  purge(before: Date): Promise<number>;
}
