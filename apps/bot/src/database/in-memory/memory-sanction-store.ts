import type {
  ExpiredBan,
  NewSanction,
  NewScheduledSanction,
  PanelGrant,
  Sanction,
  SanctionCommand,
  SanctionKind,
  SanctionStore,
  ScheduledSanction,
  ScheduledStatus,
} from "@/domain/moderation/sanction-store.ts";

type StoredCommand = SanctionCommand & { status: "pending" | "done" | "failed" };
type StoredScheduled = ScheduledSanction & { nextAttemptAt: Date; processedAt: Date | null };

/** Stockage de développement et de test : perdu au redémarrage. */
export class MemorySanctionStore implements SanctionStore {
  readonly sanctions: Sanction[] = [];
  private readonly commands: StoredCommand[] = [];
  readonly scheduled: StoredScheduled[] = [];
  private readonly lifts = new Map<number, { attempts: number; after: Date }>();
  private next = 1;
  /** `guildId:discordId` of the panel administrators added by hand, and of those kept out of moderation. */
  readonly panelAdmins = new Set<string>();
  readonly blockedAdmins = new Set<string>();

  async add(sanction: NewSanction): Promise<Sanction> {
    await this.close(sanction.guildId, sanction.memberId, sanction.kind, sanction.createdAt, null);

    const created: Sanction = { ...sanction, id: this.next, revokedAt: null, revokedBy: null };
    this.next += 1;
    this.sanctions.push(created);

    return created;
  }

  async close(guildId: string, memberId: string, kind: SanctionKind, at: Date, by: string | null): Promise<number> {
    let closed = 0;

    this.sanctions.forEach((sanction, index) => {
      if (isActive(sanction, at) && sanction.guildId === guildId && sanction.memberId === memberId && sanction.kind === kind) {
        this.sanctions[index] = { ...sanction, revokedAt: at, revokedBy: by };
        closed += 1;
      }
    });

    return closed;
  }

  async find(id: number): Promise<Sanction | null> {
    return this.sanctions.find((sanction) => sanction.id === id) ?? null;
  }

  async hasActive(guildId: string, memberId: string, kind: SanctionKind, now: Date): Promise<boolean> {
    return this.sanctions.some(
      (sanction) => sanction.guildId === guildId && sanction.memberId === memberId && sanction.kind === kind && isActive(sanction, now),
    );
  }

  async discard(guildId: string, memberId: string, kind: SanctionKind, since: Date): Promise<number> {
    const kept = this.sanctions.filter(
      (sanction) =>
        !(sanction.guildId === guildId && sanction.memberId === memberId && sanction.kind === kind && sanction.createdAt >= since),
    );
    const removed = this.sanctions.length - kept.length;
    this.sanctions.splice(0, this.sanctions.length, ...kept);

    return removed;
  }

  async purgeClosedBefore(before: Date): Promise<number> {
    const stillBanned = new Set(
      this.sanctions
        .filter((item) => item.kind === "ban" && item.revokedAt === null && item.endsAt !== null)
        .map((item) => `${item.guildId}:${item.memberId}`),
    );
    const kept = this.sanctions.filter((sanction) => {
      if (sanction.kind === "ban" && sanction.endsAt !== null && stillBanned.has(`${sanction.guildId}:${sanction.memberId}`)) {
        return true;
      }

      const ended = sanction.revokedAt ?? sanction.endsAt;

      // A temporary ban is only over once it has been lifted.
      if (sanction.kind === "ban" && sanction.revokedAt === null) return true;

      return !(ended && ended.getTime() < before.getTime());
    });
    const removed = this.sanctions.length - kept.length;
    this.sanctions.splice(0, this.sanctions.length, ...kept);
    this.keepScheduled((item) => !(item.processedAt && item.processedAt.getTime() < before.getTime()));

    return removed;
  }

  async enqueueCommand(guildId: string, sanctionId: number, requestedBy: string): Promise<void> {
    this.commands.push({ id: crypto.randomUUID(), guildId, action: "revoke", sanctionId, requestedBy, status: "pending" });
  }

  async enqueueBan(guildId: string, memberId: string, reason: string, requestedBy: string): Promise<void> {
    this.commands.push({ id: crypto.randomUUID(), guildId, action: "ban", memberId, reason, requestedBy, status: "pending" });
  }

  async pendingCommands(limit: number): Promise<readonly SanctionCommand[]> {
    return this.commands
      .filter((command) => command.status === "pending")
      .slice(0, limit)
      .map(({ status: _status, ...command }) => command);
  }

  async finishCommand(id: string, status: "done" | "failed"): Promise<void> {
    const command = this.commands.find((candidate) => candidate.id === id);

    if (command) {
      command.status = status;
    }
  }

  async expiredBans(now: Date, limit: number): Promise<readonly ExpiredBan[]> {
    return this.sanctions
      .flatMap(({ id, guildId, memberId, kind, reason, endsAt, revokedAt }): ExpiredBan[] => {
        const lift = this.lifts.get(id);
        const due = kind === "ban" && revokedAt === null && endsAt !== null && endsAt <= now && !(lift && lift.after > now);

        return due && endsAt ? [{ id, guildId, memberId, endsAt, reason, attempts: lift?.attempts ?? 0 }] : [];
      })
      .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime())
      .slice(0, limit);
  }

  async postponeLift(id: number, attempts: number, after: Date): Promise<void> {
    this.lifts.set(id, { attempts, after });
  }

  async temporaryBanReasons(guildId: string, memberId: string): Promise<readonly string[]> {
    return this.sanctions.flatMap((item) =>
      item.guildId === guildId && item.memberId === memberId && item.kind === "ban" && item.endsAt !== null ? [item.reason] : [],
    );
  }

  async adoptReissued(id: number, reason: string): Promise<void> {
    const index = this.sanctions.findIndex((item) => item.id === id);
    const current = this.sanctions[index];

    if (current) this.sanctions[index] = { ...current, endsAt: null, moderatorId: null, reason };
  }

  async panelGrant(guildId: string, discordId: string): Promise<PanelGrant> {
    const key = `${guildId}:${discordId}`;

    return { manual: this.panelAdmins.has(key), blocked: this.blockedAdmins.has(key) };
  }

  async cancelScheduledBy(guildId: string, requestedBy: string, at: Date): Promise<number> {
    const open = this.scheduled.filter(
      (item) => item.guildId === guildId && item.requestedBy === requestedBy && (item.status === "pending" || item.status === "running"),
    );

    for (const item of open) this.patch(item.id, { status: "cancelled", processedAt: at });

    return open.length;
  }

  async schedule(sanction: NewScheduledSanction): Promise<ScheduledSanction> {
    const created: StoredScheduled = {
      ...sanction,
      id: this.next,
      status: "pending",
      attempts: 0,
      error: null,
      nextAttemptAt: sanction.startsAt,
      processedAt: null,
    };
    this.next += 1;
    this.scheduled.push(created);

    return created;
  }

  async scheduledOf(guildId: string, limit: number): Promise<readonly ScheduledSanction[]> {
    return this.scheduled
      .filter((item) => item.guildId === guildId && (item.status === "pending" || item.status === "running"))
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id - b.id)
      .slice(0, limit);
  }

  async cancelScheduled(guildId: string, id: number, at: Date): Promise<ScheduledSanction | null> {
    const found = this.scheduled.find((item) => item.id === id && item.guildId === guildId && item.status === "pending");

    return found ? this.patch(id, { status: "cancelled", processedAt: at }) : null;
  }

  async claimDue(now: Date, until: Date, limit: number): Promise<readonly ScheduledSanction[]> {
    return this.scheduled
      .filter((item) => (item.status === "pending" || item.status === "running") && item.nextAttemptAt <= now)
      .sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime())
      .slice(0, limit)
      .map((item) => this.patch(item.id, { status: "running", attempts: item.attempts + 1, nextAttemptAt: until }))
      .filter((item) => item !== null);
  }

  async finishScheduled(id: number, status: ScheduledStatus, at: Date, error?: string): Promise<void> {
    this.patch(id, { status, processedAt: at, error: error?.slice(0, 300) ?? null });
  }

  async retryScheduled(id: number, after: Date, error: string): Promise<void> {
    if (this.scheduled.find((item) => item.id === id)?.status !== "running") return;

    this.patch(id, { status: "pending", nextAttemptAt: after, error: error.slice(0, 300) });
  }

  async forgetProcessed(guildId: string, memberId: string): Promise<void> {
    this.keepScheduled(
      (item) => !(item.guildId === guildId && item.memberId === memberId && item.status !== "pending" && item.status !== "running"),
    );
  }

  private patch(id: number, change: Partial<StoredScheduled>): StoredScheduled | null {
    const index = this.scheduled.findIndex((item) => item.id === id);
    const current = this.scheduled[index];

    if (!current) return null;

    const next = { ...current, ...change };
    this.scheduled[index] = next;

    return next;
  }

  private keepScheduled(keep: (item: StoredScheduled) => boolean): void {
    this.scheduled.splice(0, this.scheduled.length, ...this.scheduled.filter(keep));
  }
}

function isActive(sanction: Sanction, now: Date): boolean {
  return sanction.revokedAt === null && (sanction.kind === "ban" || sanction.endsAt === null || sanction.endsAt.getTime() > now.getTime());
}
