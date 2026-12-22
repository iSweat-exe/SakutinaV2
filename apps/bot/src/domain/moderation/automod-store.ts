import type { AutomodAction, AutomodRule } from "./automod-rules.ts";

export type ScopeMode = "all" | "only" | "except";

export type AutomodFilter = Readonly<{
  id: number;
  guildId: string;
  name: string;
  pattern: string;
  channelMode: ScopeMode;
  channelIds: readonly string[];
  roleMode: ScopeMode;
  roleIds: readonly string[];
  action: AutomodAction;
  enabled: boolean;
  /** Why the bot cannot compile the pattern; `null` when it can. */
  error: string | null;
}>;

export type OffenceOutcome = "deleted" | "warned" | "muted" | "banned";

/** A handled message. Its content is never part of it. */
export type Offence = Readonly<{
  guildId: string;
  memberId: string;
  rule: AutomodRule | "filter";
  filterId: number | null;
  channelId: string;
  outcome: OffenceOutcome;
  /** Duration of the mute or of the temporary ban. */
  minutes: number | null;
  /** Whether it counts towards the sanction ladder. */
  ladder: boolean;
  createdAt: Date;
}>;

export type CheckedCount = Readonly<{ guildId: string; day: string; count: number }>;

export interface AutomodStore {
  listFilters(guildId: string): Promise<readonly AutomodFilter[]>;
  setFilterError(guildId: string, filterId: number, error: string | null): Promise<void>;
  addOffence(offence: Offence): Promise<void>;
  countLadderOffences(guildId: string, memberId: string, since: Date): Promise<number>;
  addChecked(counts: readonly CheckedCount[]): Promise<void>;
  /** Deletes offences and daily counts older than `before`; returns how many rows went. */
  purgeBefore(before: Date): Promise<number>;
  forgetMember(guildId: string, memberId: string): Promise<void>;
}
