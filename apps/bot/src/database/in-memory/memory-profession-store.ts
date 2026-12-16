import type { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import type { ActPlanner, ProfessionStore, TradeOptions, TradePlanner, TradeRun } from "@/domain/professions/profession-store.ts";
import type {
  CastRef,
  CastRow,
  CastState,
  MarketEntry,
  PlotRow,
  ProfessionState,
  ProfessionWrites,
} from "@/domain/professions/profession-types.ts";

const keyOf = (guildId: string, memberId: string) => `${guildId}:${memberId}`;

/** Métiers de développement et de test : perdus au redémarrage. Mêmes règles que la base. */
export class MemoryProfessionStore implements ProfessionStore {
  private readonly memberships = new Map<string, Map<string, number>>();
  private readonly inventories = new Map<string, Map<string, number>>();
  private readonly plots = new Map<string, Map<number, PlotRow>>();
  private readonly castRows = new Map<string, CastRow>();
  private readonly markets = new Map<string, Map<string, MarketEntry>>();

  constructor(private readonly economy: MemoryEconomyStore) {}

  async state(guildId: string, memberId: string): Promise<ProfessionState> {
    return this.snapshot(guildId, memberId);
  }

  async market(guildId: string): Promise<ReadonlyMap<string, MarketEntry>> {
    return new Map(this.markets.get(guildId) ?? []);
  }

  async act<T>(guildId: string, memberId: string, at: Date, plan: ActPlanner<T>): Promise<T> {
    // Aucune attente entre la lecture et l'écriture : dans ce processus, l'opération est atomique.
    const planned = plan(this.snapshot(guildId, memberId));

    this.write(guildId, memberId, planned.writes, at);

    return planned.result;
  }

  async trade<T>(guildId: string, memberId: string, key: string, options: TradeOptions, plan: TradePlanner<T>): Promise<TradeRun<T>> {
    let result: { value: T; writes: ProfessionWrites } | null = null;
    const outcome = await this.economy.transactLoose(
      guildId,
      memberId,
      key,
      (account, pools) => {
        const planned = plan(this.snapshot(guildId, memberId), account, pools);

        result = { value: planned.result, writes: planned.writes };

        return planned.mutation ?? null;
      },
      { at: options.at },
      () => {
        if (result) {
          this.write(guildId, memberId, result.writes, options.at);
        }
      },
    );

    if (outcome.replayed || !result) {
      return { replayed: true, result: null };
    }

    return { replayed: false, result: (result as { value: T }).value };
  }

  async casts(states: readonly CastState[]): Promise<readonly CastRef[]> {
    return [...this.castRows]
      .filter(([, cast]) => states.includes(cast.state))
      .map(([key, cast]) => {
        const [guildId = "", memberId = ""] = key.split(":");

        return { guildId, memberId, cast };
      });
  }

  async purgeFinishedCasts(before: Date): Promise<number> {
    let purged = 0;

    for (const [key, cast] of this.castRows) {
      if (cast.finishedAt && cast.finishedAt < before) {
        this.castRows.delete(key);
        purged += 1;
      }
    }

    return purged;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    const key = keyOf(guildId, memberId);

    this.memberships.delete(key);
    this.inventories.delete(key);
    this.plots.delete(key);
    this.castRows.delete(key);
  }

  private snapshot(guildId: string, memberId: string): ProfessionState {
    const key = keyOf(guildId, memberId);

    return {
      memberships: new Map(this.memberships.get(key) ?? []),
      inventory: new Map(this.inventories.get(key) ?? []),
      plots: [...(this.plots.get(key)?.values() ?? [])].sort((a, b) => a.slot - b.slot),
      cast: this.castRows.get(key) ?? null,
      market: new Map(this.markets.get(guildId) ?? []),
    };
  }

  private write(guildId: string, memberId: string, writes: ProfessionWrites, at: Date): void {
    const key = keyOf(guildId, memberId);

    for (const professionId of writes.unlock ?? []) {
      const memberships = this.memberships.get(key) ?? new Map<string, number>();

      memberships.set(professionId, memberships.get(professionId) ?? 0);
      this.memberships.set(key, memberships);
    }

    for (const { professionId, delta } of writes.xp ?? []) {
      const memberships = this.memberships.get(key);

      if (memberships?.has(professionId)) {
        memberships.set(professionId, Math.max(0, memberships.get(professionId)! + delta));
      }
    }

    for (const { itemId, delta } of writes.inventory ?? []) {
      const inventory = this.inventories.get(key) ?? new Map<string, number>();
      const next = (inventory.get(itemId) ?? 0) + delta;

      if (next < 0) {
        throw new Error(`profession inventory would go negative: ${itemId}`);
      }

      if (next === 0) {
        inventory.delete(itemId);
      } else {
        inventory.set(itemId, next);
      }

      this.inventories.set(key, inventory);
    }

    for (const write of writes.plots ?? []) {
      const plots = this.plots.get(key) ?? new Map<number, PlotRow>();

      if (write.plant) {
        plots.set(write.slot, { slot: write.slot, ...write.plant });
      } else {
        plots.delete(write.slot);
      }

      this.plots.set(key, plots);
    }

    if (writes.cast) {
      this.castRows.set(key, writes.cast);
    }

    for (const { itemId, pressureMilli } of writes.market ?? []) {
      const market = this.markets.get(guildId) ?? new Map<string, MarketEntry>();

      market.set(itemId, { pressureMilli, updatedAt: at });
      this.markets.set(guildId, market);
    }
  }
}
