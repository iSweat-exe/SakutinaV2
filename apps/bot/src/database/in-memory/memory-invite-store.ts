import type { InviteStore, InviterStats } from "@/domain/invites/invite-store.ts";

type Row = { inviterId: string | null; code: string | null; joinedAt: Date; leftAt: Date | null };

/** Stockage de développement et de test : perdu au redémarrage. */
export class MemoryInviteStore implements InviteStore {
  private readonly rows = new Map<string, Map<string, Row>>();

  private guild(guildId: string): Map<string, Row> {
    const existing = this.rows.get(guildId);

    if (existing) {
      return existing;
    }

    const created = new Map<string, Row>();
    this.rows.set(guildId, created);

    return created;
  }

  async recordJoin(guildId: string, memberId: string, inviterId: string | null, code: string | null, at: Date): Promise<void> {
    this.guild(guildId).set(memberId, { inviterId, code, joinedAt: at, leftAt: null });
  }

  async recordLeave(guildId: string, memberId: string, at: Date): Promise<void> {
    const row = this.guild(guildId).get(memberId);

    if (row) {
      row.leftAt = at;
    }
  }

  async statsOf(guildId: string, inviterId: string): Promise<InviterStats> {
    const own = [...this.guild(guildId).values()].filter((row) => row.inviterId === inviterId);

    return { inviterId, joined: own.length, left: own.filter((row) => row.leftAt !== null).length };
  }

  async inviterOf(guildId: string, memberId: string): Promise<string | null> {
    return this.guild(guildId).get(memberId)?.inviterId ?? null;
  }

  async invitedBy(guildId: string, inviterId: string, limit: number) {
    return [...this.guild(guildId)]
      .filter(([, row]) => row.inviterId === inviterId)
      .sort(([, a], [, b]) => b.joinedAt.getTime() - a.joinedAt.getTime())
      .slice(0, limit)
      .map(([memberId, row]) => ({ memberId, joinedAt: row.joinedAt, present: row.leftAt === null }));
  }

  async top(guildId: string, limit: number): Promise<readonly InviterStats[]> {
    const inviters = new Set([...this.guild(guildId).values()].flatMap((row) => (row.inviterId ? [row.inviterId] : [])));
    const stats = await Promise.all([...inviters].map((id) => this.statsOf(guildId, id)));

    return stats
      .sort((a, b) => b.joined - b.left - (a.joined - a.left) || b.joined - a.joined || a.inviterId.localeCompare(b.inviterId))
      .slice(0, limit);
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    const rows = this.guild(guildId);
    rows.delete(memberId);

    for (const row of rows.values()) {
      if (row.inviterId === memberId) {
        row.inviterId = null;
      }
    }
  }
}
