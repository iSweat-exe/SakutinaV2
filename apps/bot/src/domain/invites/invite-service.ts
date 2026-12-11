import type { InviteStore, InviterStats } from "./invite-store.ts";

/** Le compteur d'invitations : « présents » = arrivés par ce membre et encore sur le serveur. */
export type InviteSummary = InviterStats & Readonly<{ present: number }>;

export const summarize = (stats: InviterStats): InviteSummary => ({ ...stats, present: Math.max(stats.joined - stats.left, 0) });

export class InviteService {
  constructor(private readonly store: InviteStore) {}

  recordJoin(guildId: string, memberId: string, inviterId: string | null, code: string | null, at: Date): Promise<void> {
    return this.store.recordJoin(guildId, memberId, inviterId, code, at);
  }

  recordLeave(guildId: string, memberId: string, at: Date): Promise<void> {
    return this.store.recordLeave(guildId, memberId, at);
  }

  async stats(guildId: string, inviterId: string): Promise<InviteSummary> {
    return summarize(await this.store.statsOf(guildId, inviterId));
  }

  inviterOf(guildId: string, memberId: string): Promise<string | null> {
    return this.store.inviterOf(guildId, memberId);
  }

  invitedBy(guildId: string, inviterId: string, limit = 5) {
    return this.store.invitedBy(guildId, inviterId, limit);
  }

  async top(guildId: string, limit = 10): Promise<readonly InviteSummary[]> {
    return (await this.store.top(guildId, limit)).map(summarize);
  }

  forget(guildId: string, memberId: string): Promise<void> {
    return this.store.forget(guildId, memberId);
  }
}
