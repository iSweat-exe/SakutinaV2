import type { NewRecord, VerificationStore } from "@/domain/verification/verification-store.ts";
import type {
  Gate,
  NewGate,
  RiskKind,
  RiskSignal,
  VerificationLink,
  VerificationRecord,
} from "@/domain/verification/verification-types.ts";

type StoredSignal = RiskSignal & { revoked: boolean };

export class MemoryVerificationStore implements VerificationStore {
  private readonly gateList = new Map<string, Gate>();
  private readonly links = new Map<string, VerificationLink & { createdAt: Date }>();
  private readonly records: VerificationRecord[] = [];
  private readonly signals: StoredSignal[] = [];

  async createGate(gate: NewGate): Promise<Gate> {
    const created: Gate = { ...gate, id: crypto.randomUUID(), messageId: null, enabled: true, status: "posted", createdAt: new Date() };
    this.gateList.set(created.id, created);
    return created;
  }

  async gate(id: string): Promise<Gate | null> {
    return this.gateList.get(id) ?? null;
  }

  async gates(guildId: string): Promise<readonly Gate[]> {
    return [...this.gateList.values()].filter((gate) => gate.guildId === guildId);
  }

  async setGateMessage(id: string, messageId: string): Promise<void> {
    const gate = this.gateList.get(id);

    if (gate) {
      this.gateList.set(id, { ...gate, messageId });
    }
  }

  async gatesToPost(limit: number): Promise<readonly Gate[]> {
    return [...this.gateList.values()].filter((gate) => gate.status === "pending").slice(0, limit);
  }

  async markGate(id: string, status: "posted" | "failed", messageId: string | null): Promise<void> {
    const gate = this.gateList.get(id);

    if (gate) {
      this.gateList.set(id, { ...gate, status, messageId: messageId ?? gate.messageId });
    }
  }

  async setGateEnabled(id: string, enabled: boolean): Promise<void> {
    const gate = this.gateList.get(id);

    if (gate) {
      this.gateList.set(id, { ...gate, enabled });
    }
  }

  async issueLink(
    link: Pick<VerificationLink, "tokenHash" | "gateId" | "guildId" | "userId" | "expiresAt"> & Readonly<{ createdAt: Date }>,
    since: Date,
    limit: number,
  ): Promise<boolean> {
    const recent = [...this.links.values()].filter((l) => l.guildId === link.guildId && l.userId === link.userId && l.createdAt >= since);

    if (recent.length >= limit) {
      return false;
    }

    this.links.set(link.tokenHash, { ...link, usedAt: null });
    return true;
  }

  async link(tokenHash: string): Promise<VerificationLink | null> {
    return this.links.get(tokenHash) ?? null;
  }

  async consumeLink(tokenHash: string, at: Date): Promise<VerificationLink | null> {
    const link = this.links.get(tokenHash);

    if (!link || link.usedAt || link.expiresAt <= at) {
      return null;
    }

    const used = { ...link, usedAt: at };
    this.links.set(tokenHash, used);
    return used;
  }

  async addRecord(record: NewRecord, at: Date): Promise<string> {
    const id = crypto.randomUUID();
    this.records.push({ ...record, id, roleGiven: false, verifiedAt: at });
    return id;
  }

  async markRoleGiven(recordId: string): Promise<void> {
    const index = this.records.findIndex((record) => record.id === recordId);
    const record = this.records[index];

    if (record) {
      this.records[index] = { ...record, roleGiven: true };
    }
  }

  async sharedIpAccounts(ipHash: string, userId: string, since: Date): Promise<number> {
    return new Set(this.records.filter((r) => r.ipHash === ipHash && r.userId !== userId && r.verifiedAt >= since).map((r) => r.userId))
      .size;
  }

  async sharedFingerprintAccounts(fingerprintHash: string, userId: string, since: Date): Promise<number> {
    return new Set(
      this.records
        .filter((r) => r.fingerprintHash === fingerprintHash && r.userId !== userId && r.verifiedAt >= since)
        .map((r) => r.userId),
    ).size;
  }

  async recentRecords(guildId: string, limit: number): Promise<readonly VerificationRecord[]> {
    return this.records
      .filter((r) => r.guildId === guildId)
      .sort((a, b) => b.verifiedAt.getTime() - a.verifiedAt.getTime())
      .slice(0, limit);
  }

  async signalsFor(userId: string, ipHash: string, limit: number): Promise<readonly Readonly<{ signal: RiskSignal; viaIp: boolean }>[]> {
    const neighbours = new Set(this.records.filter((r) => r.ipHash === ipHash).map((r) => r.userId));
    neighbours.delete(userId);

    return this.signals
      .filter((s) => !s.revoked && (s.userId === userId || neighbours.has(s.userId)))
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .slice(0, limit)
      .map((s) => ({
        signal: { guildId: s.guildId, userId: s.userId, kind: s.kind, occurredAt: s.occurredAt },
        viaIp: s.userId !== userId,
      }));
  }

  async addSignal(guildId: string, userId: string, kind: RiskKind, at: Date): Promise<boolean> {
    if (this.signals.some((s) => s.guildId === guildId && s.userId === userId && s.kind === kind)) {
      return false;
    }

    this.signals.push({ guildId, userId, kind, occurredAt: at, revoked: false });
    return true;
  }

  async removeSignal(guildId: string, userId: string, kind: RiskKind, since: Date): Promise<void> {
    const index = this.signals.findIndex((s) => s.guildId === guildId && s.userId === userId && s.kind === kind && s.occurredAt >= since);

    if (index >= 0) {
      this.signals.splice(index, 1);
    }
  }

  async revokeSignals(userId: string): Promise<number> {
    let count = 0;

    for (const signal of this.signals) {
      if (signal.userId === userId && !signal.revoked) {
        signal.revoked = true;
        count += 1;
      }
    }

    return count;
  }

  async purge(before: Date): Promise<number> {
    const kept = this.records.filter((r) => r.verifiedAt >= before);
    const removed = this.records.length - kept.length;
    this.records.length = 0;
    this.records.push(...kept);

    for (const [hash, link] of this.links) {
      if (link.expiresAt < before) {
        this.links.delete(hash);
      }
    }

    for (let i = this.signals.length - 1; i >= 0; i -= 1) {
      if ((this.signals[i]?.occurredAt ?? before) < before) {
        this.signals.splice(i, 1);
      }
    }

    return removed;
  }
}
