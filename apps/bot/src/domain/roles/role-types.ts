/** Where a temporary role comes from: staff (`command`, `mass`) or the member's own choice (`menu`, `shop`). */
export type RoleGrantSource = "command" | "mass" | "menu" | "shop";

export type RoleGrant = Readonly<{
  guildId: string;
  memberId: string;
  roleId: string;
  source: RoleGrantSource;
  expiresAt: Date;
  /** When the expiry job looks at it next: the end of the role, then later attempts if Discord refused. */
  nextAttemptAt: Date;
  attempts: number;
  createdAt: Date;
}>;

/** `gone`: the member, the role or the server is not there any more. */
export type RoleChange = "ok" | "gone" | "failed";

/** The only way the domain touches Discord roles. */
export interface MemberRolePort {
  /** Does the member hold the role? `null`: not on the server. `fresh` asks Discord instead of trusting the cache. */
  holds(guildId: string, memberId: string, roleId: string, options?: Readonly<{ fresh?: boolean }>): Promise<boolean | null>;
  add(guildId: string, memberId: string, roleId: string, reason: string): Promise<RoleChange>;
  remove(guildId: string, memberId: string, roleId: string, reason: string): Promise<RoleChange>;
}

export type RoleJobStatus = "running" | "done" | "cancelled" | "failed";

/** Why a mass operation stopped on its own. */
export type RoleJobFailure = "missing_role" | "unsafe_role" | "missing_source" | "discord";

export type RoleJob = Readonly<{
  id: string;
  guildId: string;
  roleId: string;
  /** Only the members who hold this role; `null`: everyone. */
  sourceRoleId: string | null;
  includeBots: boolean;
  durationSeconds: number | null;
  requestedBy: string;
  channelId: string;
  /** The progress message, when the bot could post one. */
  messageId: string | null;
  status: RoleJobStatus;
  failure: RoleJobFailure | null;
  /** Last member handled: Discord lists members by ascending id, so a restart resumes right after. */
  cursor: string | null;
  total: number;
  processed: number;
  added: number;
  skipped: number;
  failed: number;
  createdAt: Date;
  updatedAt: Date;
  finishedAt: Date | null;
}>;

export type DirectoryMember = Readonly<{ id: string; bot: boolean; roleIds: readonly string[] }>;

/** What a mass operation reads from Discord. */
export interface RoleDirectory {
  /** `null` when the role can still be handed out. */
  problem(guildId: string, roleId: string): Promise<"missing_role" | "unsafe_role" | null>;
  roleExists(guildId: string, roleId: string): Promise<boolean>;
  /** The members after `after`, by ascending id; `null` when the server cannot be read right now. */
  page(guildId: string, after: string | null, limit: number): Promise<readonly DirectoryMember[] | null>;
  /** How many members the operation will go through. */
  count(guildId: string, sourceRoleId: string | null, includeBots: boolean): Promise<number>;
}
