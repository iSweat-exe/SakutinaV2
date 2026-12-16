import { and, eq, inArray, lt, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { transactIn, type Tx } from "@/database/postgres/repositories/postgres-economy-store.ts";
import {
  professionCast,
  professionInventory,
  professionMarket,
  professionMembership,
  professionPlot,
} from "@/database/postgres/schema/index.ts";
import type { ActPlanner, ProfessionStore, TradeOptions, TradePlanner, TradeRun } from "@/domain/professions/profession-store.ts";
import type {
  CastRef,
  CastRow,
  CastState,
  MarketEntry,
  ProfessionPlan,
  ProfessionState,
  ProfessionWrites,
} from "@/domain/professions/profession-types.ts";

type CastDbRow = typeof professionCast.$inferSelect;

/**
 * Métiers sur PostgreSQL. Ordre de verrouillage, partout le même : les opérations du membre (verrou consultatif), puis
 * les lignes de marché des denrées vendues (par identifiant), puis son compte et les caisses du serveur (comme
 * `PostgresEconomyStore`). Jamais d'interblocage.
 */
export class PostgresProfessionStore implements ProfessionStore {
  constructor(private readonly db: Database) {}

  state(guildId: string, memberId: string): Promise<ProfessionState> {
    return this.db.transaction((tx) => readState(tx, guildId, memberId, true));
  }

  async market(guildId: string): Promise<ReadonlyMap<string, MarketEntry>> {
    return this.db.transaction((tx) => readMarket(tx, guildId));
  }

  act<T>(guildId: string, memberId: string, at: Date, plan: ActPlanner<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await lockMember(tx, guildId, memberId);

      const planned = plan(await readState(tx, guildId, memberId, false));

      await writeState(tx, guildId, memberId, planned.writes, at);

      return planned.result;
    });
  }

  trade<T>(guildId: string, memberId: string, key: string, options: TradeOptions, plan: TradePlanner<T>): Promise<TradeRun<T>> {
    return this.db.transaction(async (tx) => {
      await lockMember(tx, guildId, memberId);

      const items = [...new Set(options.itemIds)].sort();

      if (items.length > 0) {
        // Les lignes existent (pression nulle) puis sont verrouillées : deux ventes de la même denrée s'écrivent l'une après l'autre.
        await tx
          .insert(professionMarket)
          .values(items.map((itemId) => ({ guildId, itemId, pressureMilli: 0, updatedAt: options.at })))
          .onConflictDoNothing();
        await tx
          .select()
          .from(professionMarket)
          .where(and(eq(professionMarket.guildId, guildId), inArray(professionMarket.itemId, items)))
          .orderBy(professionMarket.itemId)
          .for("update");
      }

      const state = await readState(tx, guildId, memberId, true);
      let planned: ProfessionPlan<T> | null = null;
      const outcome = await transactIn(
        tx,
        guildId,
        memberId,
        key,
        (account, pools) => {
          planned = plan(state, account, pools);

          return planned.mutation ?? null;
        },
        { at: options.at },
      );

      if (outcome.replayed || !planned) {
        return { replayed: true, result: null };
      }

      const done: ProfessionPlan<T> = planned;

      await writeState(tx, guildId, memberId, done.writes, options.at);

      return { replayed: false, result: done.result };
    });
  }

  async casts(states: readonly CastState[]): Promise<readonly CastRef[]> {
    if (states.length === 0) {
      return [];
    }

    const rows = await this.db
      .select()
      .from(professionCast)
      .where(inArray(professionCast.state, [...states]));

    return rows.map((row) => ({ guildId: row.guildId, memberId: row.memberId, cast: toCast(row) }));
  }

  async purgeFinishedCasts(before: Date): Promise<number> {
    const deleted = await this.db
      .delete(professionCast)
      .where(and(inArray(professionCast.state, ["caught", "escaped", "abandoned"]), lt(professionCast.finishedAt, before)))
      .returning({ guildId: professionCast.guildId });

    return deleted.length;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockMember(tx, guildId, memberId);
      await tx
        .delete(professionMembership)
        .where(and(eq(professionMembership.guildId, guildId), eq(professionMembership.memberId, memberId)));
      await tx.delete(professionInventory).where(and(eq(professionInventory.guildId, guildId), eq(professionInventory.memberId, memberId)));
      await tx.delete(professionPlot).where(and(eq(professionPlot.guildId, guildId), eq(professionPlot.memberId, memberId)));
      await tx.delete(professionCast).where(and(eq(professionCast.guildId, guildId), eq(professionCast.memberId, memberId)));
    });
  }
}

/** Verrou consultatif de transaction : les opérations de métier d'un même membre s'exécutent l'une après l'autre. */
async function lockMember(tx: Tx, guildId: string, memberId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`profession:${guildId}:${memberId}`}))`);
}

async function readMarket(tx: Tx, guildId: string): Promise<ReadonlyMap<string, MarketEntry>> {
  const rows = await tx.select().from(professionMarket).where(eq(professionMarket.guildId, guildId));

  return new Map(rows.map((row) => [row.itemId, { pressureMilli: row.pressureMilli, updatedAt: row.updatedAt }]));
}

async function readState(tx: Tx, guildId: string, memberId: string, withMarket: boolean): Promise<ProfessionState> {
  const memberships = await tx
    .select()
    .from(professionMembership)
    .where(and(eq(professionMembership.guildId, guildId), eq(professionMembership.memberId, memberId)));
  const inventory = await tx
    .select()
    .from(professionInventory)
    .where(and(eq(professionInventory.guildId, guildId), eq(professionInventory.memberId, memberId)));
  const plots = await tx
    .select()
    .from(professionPlot)
    .where(and(eq(professionPlot.guildId, guildId), eq(professionPlot.memberId, memberId)))
    .orderBy(professionPlot.slot);
  const [cast] = await tx
    .select()
    .from(professionCast)
    .where(and(eq(professionCast.guildId, guildId), eq(professionCast.memberId, memberId)));

  return {
    memberships: new Map(memberships.map((row) => [row.professionId, row.xp])),
    inventory: new Map(inventory.map((row) => [row.itemId, row.quantity])),
    plots: plots.map((row) => ({ slot: row.slot, cropId: row.cropId, plantedAt: row.plantedAt, readyAt: row.readyAt })),
    cast: cast ? toCast(cast) : null,
    market: withMarket ? await readMarket(tx, guildId) : new Map(),
  };
}

async function writeState(tx: Tx, guildId: string, memberId: string, writes: ProfessionWrites, at: Date): Promise<void> {
  for (const professionId of writes.unlock ?? []) {
    await tx.insert(professionMembership).values({ guildId, memberId, professionId, xp: 0, unlockedAt: at }).onConflictDoNothing();
  }

  for (const { professionId, delta } of writes.xp ?? []) {
    await tx
      .update(professionMembership)
      .set({ xp: sql`greatest(${professionMembership.xp} + ${delta}, 0)` })
      .where(
        and(
          eq(professionMembership.guildId, guildId),
          eq(professionMembership.memberId, memberId),
          eq(professionMembership.professionId, professionId),
        ),
      );
  }

  for (const { itemId, delta } of writes.inventory ?? []) {
    await changeInventory(tx, guildId, memberId, itemId, delta, at);
  }

  for (const write of writes.plots ?? []) {
    if (write.plant) {
      await tx
        .insert(professionPlot)
        .values({ guildId, memberId, slot: write.slot, ...write.plant })
        .onConflictDoUpdate({
          target: [professionPlot.guildId, professionPlot.memberId, professionPlot.slot],
          set: write.plant,
        });
    } else {
      await tx
        .delete(professionPlot)
        .where(and(eq(professionPlot.guildId, guildId), eq(professionPlot.memberId, memberId), eq(professionPlot.slot, write.slot)));
    }
  }

  if (writes.cast) {
    const values = {
      state: writes.cast.state,
      channelId: writes.cast.channelId,
      messageId: writes.cast.messageId,
      startedAt: writes.cast.startedAt,
      biteAt: writes.cast.biteAt,
      expiresAt: writes.cast.expiresAt,
      finishedAt: writes.cast.finishedAt,
    };

    await tx
      .insert(professionCast)
      .values({ guildId, memberId, ...values })
      .onConflictDoUpdate({ target: [professionCast.guildId, professionCast.memberId], set: values });
  }

  for (const { itemId, pressureMilli } of writes.market ?? []) {
    await tx
      .insert(professionMarket)
      .values({ guildId, itemId, pressureMilli, updatedAt: at })
      .onConflictDoUpdate({ target: [professionMarket.guildId, professionMarket.itemId], set: { pressureMilli, updatedAt: at } });
  }
}

/** Change la quantité d'une ressource ; la ligne disparaît à zéro. Refuse de passer sous zéro (le plan l'a déjà vérifié). */
async function changeInventory(tx: Tx, guildId: string, memberId: string, itemId: string, delta: number, at: Date): Promise<void> {
  const where = and(
    eq(professionInventory.guildId, guildId),
    eq(professionInventory.memberId, memberId),
    eq(professionInventory.itemId, itemId),
  );
  const [row] = await tx.select().from(professionInventory).where(where).for("update");
  const next = (row?.quantity ?? 0) + delta;

  if (next < 0) {
    throw new Error(`profession inventory would go negative: ${itemId}`);
  }

  if (!row) {
    if (next > 0) {
      await tx.insert(professionInventory).values({ guildId, memberId, itemId, quantity: next, updatedAt: at });
    }
  } else if (next === 0) {
    await tx.delete(professionInventory).where(where);
  } else {
    await tx.update(professionInventory).set({ quantity: next, updatedAt: at }).where(where);
  }
}

function toCast(row: CastDbRow): CastRow {
  return {
    state: row.state as CastState,
    channelId: row.channelId,
    messageId: row.messageId,
    startedAt: row.startedAt,
    biteAt: row.biteAt,
    expiresAt: row.expiresAt,
    finishedAt: row.finishedAt,
  };
}
