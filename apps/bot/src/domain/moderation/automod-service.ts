import { createSerialQueue, type SerialQueue } from "@/shared/serial-queue.ts";
import { TtlCache } from "@/shared/ttl-cache.ts";
import type { MessageFacts, Violation } from "./automod.ts";
import type { AutomodFilter, AutomodStore, Offence, ScopeMode } from "./automod-store.ts";
import type { CompiledPattern, PatternEngine } from "./pattern-engine.ts";

const FILTERS_TTL_MS = 10_000;
const MAX_COMPILED = 500;
/** Offences and daily counts are activity data. */
const RETENTION_DAYS = 30;
const RECENT_SANCTION_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

const inScope = (mode: ScopeMode, listed: readonly string[], present: readonly string[]) =>
  mode === "all" || listed.some((id) => present.includes(id)) === (mode === "only");

type Compiled = CompiledPattern | Readonly<{ error: string }>;

/** Custom filters, offences and the daily count of checked messages. */
export class AutomodService {
  private readonly filters = new TtlCache<readonly AutomodFilter[]>(FILTERS_TTL_MS);
  private readonly compiled = new Map<string, Compiled>();
  private readonly queues = new Map<string, { run: SerialQueue; pending: number }>();
  private readonly sanctioned = new Map<string, number>();
  private checked = new Map<string, { guildId: string; day: string; count: number }>();

  constructor(
    private readonly store: AutomodStore,
    /** `null` without the native addon: custom filters are then skipped. */
    private readonly engine: PatternEngine | null,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async enabledFilters(guildId: string): Promise<readonly AutomodFilter[]> {
    if (!this.engine) return [];

    const all = this.filters.peek(guildId) ?? (await this.filters.get(guildId, () => this.store.listFilters(guildId)));

    return all.filter((filter) => filter.enabled);
  }

  /** The filters that match, in creation order. A pattern that does not compile is reported to the panel and skipped. */
  async matching(filters: readonly AutomodFilter[], facts: MessageFacts): Promise<readonly Violation[]> {
    const found: Violation[] = [];

    for (const filter of filters) {
      if (!inScope(filter.channelMode, filter.channelIds, facts.channelIds)) continue;
      if (!inScope(filter.roleMode, filter.roleIds, facts.roleIds)) continue;

      const pattern = this.compile(filter.pattern);

      if (!pattern) continue;

      const error = "error" in pattern ? pattern.error : null;

      if (error !== filter.error) {
        await this.store.setFilterError(filter.guildId, filter.id, error);
        this.filters.delete(filter.guildId);
      }

      if (!("error" in pattern) && pattern.test(facts.text)) {
        found.push({ rule: "filter", action: filter.action, filter: { id: filter.id, name: filter.name } });
      }
    }

    return found;
  }

  private compile(source: string): Compiled | null {
    if (!this.engine) return null;

    let entry = this.compiled.get(source);

    if (entry) {
      // Re-inserted so that the oldest entry is the least recently used one.
      this.compiled.delete(source);
    } else {
      try {
        entry = this.engine(source);
      } catch (error) {
        entry = { error: (error instanceof Error ? error.message : String(error)).slice(0, 300) };
      }

      if (this.compiled.size >= MAX_COMPILED) {
        this.compiled.delete(this.compiled.keys().next().value!);
      }
    }

    this.compiled.set(source, entry);

    return entry;
  }

  /** Handles one member's messages one at a time, so that a burst cannot be sanctioned twice. */
  serialize<Result>(guildId: string, memberId: string, task: () => Promise<Result>): Promise<Result> {
    const key = `${guildId}:${memberId}`;
    const queue = this.queues.get(key) ?? { run: createSerialQueue(), pending: 0 };

    this.queues.set(key, queue);
    queue.pending += 1;

    return queue.run(task).finally(() => {
      queue.pending -= 1;

      if (queue.pending === 0) this.queues.delete(key);
    });
  }

  /** A message written before the member's last sanction is part of what was just sanctioned. */
  isAlreadySanctioned(guildId: string, memberId: string, writtenAt: number): boolean {
    const at = this.sanctioned.get(`${guildId}:${memberId}`);

    return at !== undefined && writtenAt <= at;
  }

  noteSanction(guildId: string, memberId: string): void {
    this.sanctioned.set(`${guildId}:${memberId}`, this.clock().getTime());
  }

  /** This offence's rank within the window, itself included. */
  async offenceCount(guildId: string, memberId: string, windowHours: number): Promise<number> {
    const since = new Date(this.clock().getTime() - windowHours * HOUR_MS);

    return (await this.store.countLadderOffences(guildId, memberId, since)) + 1;
  }

  record(offence: Omit<Offence, "createdAt">): Promise<void> {
    return this.store.addOffence({ ...offence, createdAt: this.clock() });
  }

  /** Counted in memory and written in batches: one write per message would not scale. */
  countChecked(guildId: string): void {
    const day = this.clock().toISOString().slice(0, 10);
    const key = `${guildId}|${day}`;
    const entry = this.checked.get(key);

    if (entry) entry.count += 1;
    else this.checked.set(key, { guildId, day, count: 1 });
  }

  async flush(): Promise<void> {
    const cutoff = this.clock().getTime() - RECENT_SANCTION_MS;

    for (const [key, at] of this.sanctioned) {
      if (at < cutoff) this.sanctioned.delete(key);
    }

    if (this.checked.size === 0) return;

    const batch = this.checked;
    this.checked = new Map();

    try {
      await this.store.addChecked([...batch.values()]);
    } catch (error) {
      // Kept for the next flush.
      for (const [key, entry] of batch) {
        const current = this.checked.get(key);

        if (current) current.count += entry.count;
        else this.checked.set(key, entry);
      }

      throw error;
    }
  }

  purgeExpired(now = this.clock()): Promise<number> {
    return this.store.purgeBefore(new Date(now.getTime() - RETENTION_DAYS * DAY_MS));
  }

  forget(guildId: string, memberId: string): Promise<void> {
    this.sanctioned.delete(`${guildId}:${memberId}`);

    return this.store.forgetMember(guildId, memberId);
  }
}
