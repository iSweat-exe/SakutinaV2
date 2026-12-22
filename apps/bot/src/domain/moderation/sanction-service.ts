import {
  AUTOMOD_ACTOR,
  type ExpiredBan,
  type NewScheduledSanction,
  type PanelGrant,
  type Sanction,
  type SanctionCommand,
  type SanctionKind,
  type SanctionStore,
  type ScheduledSanction,
} from "./sanction-store.ts";

const DAY_MS = 86_400_000;
/** How long a lift is remembered, to outlast the delay the Discord events wait before recording an unknown sanction. */
const LIFT_MEMORY_MS = 60_000;
/** A scheduled sanction being applied is taken again after this long if nothing recorded its outcome. */
const CLAIM_MS = 5 * 60_000;

/** Sanctions closées ou échues : gardées 30 jours comme le journal d'audit, puis supprimées. */
export const CLOSED_SANCTION_RETENTION_DAYS = 30;

/** Les sanctions actives (mutes, bannissements) que le panneau affiche et peut lever. */
export class SanctionService {
  private readonly lifted = new Map<string, number>();

  constructor(
    private readonly store: SanctionStore,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  recordMute(guildId: string, memberId: string, moderatorId: string | null, reason: string, durationMs: number): Promise<Sanction> {
    const now = this.clock();

    return this.store.add({
      guildId,
      memberId,
      kind: "mute",
      moderatorId,
      reason,
      createdAt: now,
      endsAt: new Date(now.getTime() + durationMs),
    });
  }

  recordBan(guildId: string, memberId: string, moderatorId: string | null, reason: string, endsAt: Date | null = null): Promise<Sanction> {
    return this.store.add({ guildId, memberId, kind: "ban", moderatorId, reason, createdAt: this.clock(), endsAt });
  }

  /**
   * Une sanction vue dans Discord (auteur inconnu) n'est enregistrée que si le bot ne la connaît pas déjà. `seenAt` is when
   * Discord reported it: one lifted since then must not come back as active.
   */
  async recordUnknownIfAbsent(
    kind: SanctionKind,
    guildId: string,
    memberId: string,
    reason: string,
    endsAt: Date | null,
    seenAt?: Date,
  ): Promise<boolean> {
    const now = this.clock();
    const liftedAt = this.lifted.get(liftKey(kind, guildId, memberId));

    if (seenAt && liftedAt !== undefined && liftedAt >= seenAt.getTime()) {
      return false;
    }

    if (await this.store.hasActive(guildId, memberId, kind, now)) {
      return false;
    }

    await this.store.add({ guildId, memberId, kind, moderatorId: null, reason, createdAt: now, endsAt: kind === "mute" ? endsAt : null });

    return true;
  }

  /** Le mute ou le bannissement a pris fin (levé par un modérateur, par le panneau ou dans Discord). */
  clear(kind: SanctionKind, guildId: string, memberId: string, by: string | null): Promise<number> {
    const now = this.clock();
    this.rememberLift(liftKey(kind, guildId, memberId), now.getTime());

    return this.store.close(guildId, memberId, kind, now, by);
  }

  /** La sanction n'aurait jamais dû exister (posée par une attaque que l'anti-nuke a annulée). */
  discard(guildId: string, memberId: string, kind: SanctionKind, since: Date): Promise<number> {
    return this.store.discard(guildId, memberId, kind, since);
  }

  find(id: number): Promise<Sanction | null> {
    return this.store.find(id);
  }

  pendingCommands(limit = 10): Promise<readonly SanctionCommand[]> {
    return this.store.pendingCommands(limit);
  }

  finishCommand(id: string, status: "done" | "failed", error?: string): Promise<void> {
    return this.store.finishCommand(id, status, this.clock(), error);
  }

  purgeExpired(now = this.clock()): Promise<number> {
    return this.store.purgeClosedBefore(new Date(now.getTime() - CLOSED_SANCTION_RETENTION_DAYS * DAY_MS));
  }

  expiredBans(limit = 10): Promise<readonly ExpiredBan[]> {
    return this.store.expiredBans(this.clock(), limit);
  }

  postponeLift(id: number, attempts: number, after: Date): Promise<void> {
    return this.store.postponeLift(id, attempts, after);
  }

  temporaryBanReasons(guildId: string, memberId: string): Promise<readonly string[]> {
    return this.store.temporaryBanReasons(guildId, memberId);
  }

  adoptReissued(id: number, reason: string): Promise<void> {
    return this.store.adoptReissued(id, reason.slice(0, 300));
  }

  panelGrant(guildId: string, discordId: string): Promise<PanelGrant> {
    return this.store.panelGrant(guildId, discordId);
  }

  cancelScheduledBy(guildId: string, requestedBy: string): Promise<number> {
    return this.store.cancelScheduledBy(guildId, requestedBy, this.clock());
  }

  schedule(sanction: NewScheduledSanction): Promise<ScheduledSanction> {
    return this.store.schedule(sanction);
  }

  scheduledOf(guildId: string, limit = 25): Promise<readonly ScheduledSanction[]> {
    return this.store.scheduledOf(guildId, limit);
  }

  cancelScheduled(guildId: string, id: number): Promise<ScheduledSanction | null> {
    return this.store.cancelScheduled(guildId, id, this.clock());
  }

  claimDue(limit = 10): Promise<readonly ScheduledSanction[]> {
    const now = this.clock();

    return this.store.claimDue(now, new Date(now.getTime() + CLAIM_MS), limit);
  }

  finishScheduled(id: number, status: "done" | "failed" | "skipped", error?: string): Promise<void> {
    return this.store.finishScheduled(id, status, this.clock(), error);
  }

  retryScheduled(id: number, after: Date, error: string): Promise<void> {
    return this.store.retryScheduled(id, after, error);
  }

  forget(guildId: string, memberId: string): Promise<void> {
    return this.store.forgetProcessed(guildId, memberId);
  }

  private rememberLift(key: string, at: number): void {
    // Entries are inserted in time order, so the old ones are at the front.
    for (const [known, seen] of this.lifted) {
      if (at - seen < LIFT_MEMORY_MS) break;
      this.lifted.delete(known);
    }

    this.lifted.delete(key);
    this.lifted.set(key, at);
  }
}

const liftKey = (kind: SanctionKind, guildId: string, memberId: string) => `${kind}:${guildId}:${memberId}`;

export { AUTOMOD_ACTOR };
