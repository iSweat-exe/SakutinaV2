import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { ACTIVE_WINDOW_MS } from "@/domain/economy/economy-rules.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import {
  candleBuckets,
  commitPoolChange,
  rollCasinoDay,
  sharePriceCents,
  utcDay,
  type PoolChange,
  type PoolState,
} from "@/domain/economy/pools.ts";
import type { Database } from "@/database/postgres/connection.ts";
import { casinoEntry, casinoFund, economyLedger, guildTreasury, marketCandle, treasuryEntry } from "@/database/postgres/schema/index.ts";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** La réserve du serveur, créée si besoin (le déclencheur lui donne sa dotation et ouvre le casino), verrouillée. */
export async function lockReserve(tx: Tx, guildId: string) {
  await tx.insert(guildTreasury).values({ guildId }).onConflictDoNothing();
  const [row] = await tx.select().from(guildTreasury).where(eq(guildTreasury.guildId, guildId)).for("update");

  if (!row) {
    throw new Error("guild treasury vanished during transaction");
  }

  return row;
}

/** Les caisses du serveur, verrouillées (réserve puis casino). */
export function lockPools(tx: Tx, guildId: string, at: Date, salaryDay?: string): Promise<PoolState> {
  return readPools(tx, guildId, at, true, salaryDay);
}

export async function readPools(tx: Tx, guildId: string, at: Date, lock: boolean, salaryDay?: string): Promise<PoolState> {
  // One round trip: the statements go out together and run in this order on the transaction's connection, so the
  // locks are still taken reserve first, then casino.
  const reserveQuery = tx.select().from(guildTreasury).where(eq(guildTreasury.guildId, guildId));
  const fundQuery = tx.select().from(casinoFund).where(eq(casinoFund.guildId, guildId));
  const [, [reserve], [fund]] = await Promise.all([
    tx.insert(guildTreasury).values({ guildId }).onConflictDoNothing(),
    lock ? reserveQuery.for("update") : reserveQuery,
    lock ? fundQuery.for("update") : fundQuery,
  ]);

  if (!reserve || !fund) {
    throw new Error("guild pools missing");
  }

  let salary = {
    day: reserve.salaryDay ?? "",
    budget: reserve.salaryBudget,
    paid: reserve.salaryPaid,
    active: reserve.salaryActive,
  };

  if (salaryDay && salary.day !== salaryDay) {
    const since = new Date(Date.parse(`${salaryDay}T00:00:00.000Z`) - ACTIVE_WINDOW_MS);
    const [count] = await tx
      .select({ active: sql<number>`count(distinct ${economyLedger.memberId})::int` })
      .from(economyLedger)
      .where(
        and(eq(economyLedger.guildId, guildId), inArray(economyLedger.reason, ["work", "daily"]), gte(economyLedger.createdAt, since)),
      );
    salary = { day: salaryDay, budget: null, paid: 0, active: Math.max(Number(count?.active ?? 0), 1) };
  }

  return rollCasinoDay(
    {
      reserve: reserve.balance,
      casino: fund.balance,
      jackpot: fund.jackpot,
      shares: fund.shares,
      float: fund.serverShares,
      salary,
      casinoDay: fund.day ?? "",
      casinoDayStart: fund.dayStart,
      casinoDayNet: fund.dayNet,
      casinoWeekNet: fund.weekNet,
      carriedLoss: fund.carriedLoss,
    },
    utcDay(at),
  );
}

export function commit(state: PoolState, change: PoolChange | undefined): PoolState {
  if (!change) {
    return state;
  }

  const next = commitPoolChange(state, change);

  if (!next) {
    throw new EconomyError(change.floatDelta ? "shares_unavailable" : "casino_limit");
  }

  return next;
}

/** Écrit les caisses, leurs journaux (un par déplacement non nul) et, si le cours a bougé, ses bougies. */
export async function writePools(
  tx: Tx,
  guildId: string,
  before: PoolState,
  after: PoolState,
  change: PoolChange | undefined,
  memberId: string | null,
  at: Date,
): Promise<void> {
  const volume = change?.volume ?? 0;
  const writes: Array<PromiseLike<unknown>> = [
    tx
      .update(guildTreasury)
      .set({
        balance: after.reserve,
        salaryDay: after.salary.day === "" ? null : after.salary.day,
        salaryBudget: after.salary.budget,
        salaryPaid: after.salary.paid,
        salaryActive: after.salary.active,
        updatedAt: at,
      })
      .where(eq(guildTreasury.guildId, guildId)),
    tx
      .update(casinoFund)
      .set({
        balance: after.casino,
        jackpot: after.jackpot,
        serverShares: after.float,
        day: after.casinoDay === "" ? null : after.casinoDay,
        dayStart: after.casinoDayStart,
        dayNet: after.casinoDayNet,
        weekNet: after.casinoWeekNet,
        carriedLoss: after.carriedLoss,
        updatedAt: at,
      })
      .where(eq(casinoFund.guildId, guildId)),
  ];

  for (const move of change?.moves ?? []) {
    if (move.amount === 0) {
      continue;
    }

    writes.push(
      move.pool === "reserve"
        ? tx
            .insert(treasuryEntry)
            .values({ id: crypto.randomUUID(), guildId, amount: move.amount, reason: move.reason, memberId, createdAt: at })
        : tx.insert(casinoEntry).values({
            id: crypto.randomUUID(),
            guildId,
            pool: move.pool,
            amount: move.amount,
            reason: move.reason,
            memberId,
            createdAt: at,
          }),
    );
  }

  if (after.casino !== before.casino || volume > 0) {
    writes.push(recordPrice(tx, guildId, sharePriceCents(after.casino, after.shares), volume, at));
  }

  // The writes do not depend on each other: they leave together instead of one round trip each.
  await Promise.all(writes);
}

/** Met à jour les bougies de 15 min et du jour : la première d'une période s'ouvre au cours de clôture précédent. */
async function recordPrice(tx: Tx, guildId: string, price: number, volume: number, at: Date): Promise<void> {
  const { quarter, day } = candleBuckets(at);

  const periods = [
    ["15m", quarter],
    ["1d", day],
  ] as const;

  await Promise.all(periods.map(([period, bucket]) => recordCandle(tx, guildId, period, bucket, price, volume)));
}

async function recordCandle(tx: Tx, guildId: string, period: "15m" | "1d", bucket: Date, price: number, volume: number): Promise<void> {
  const [last] = await tx
    .select()
    .from(marketCandle)
    .where(and(eq(marketCandle.guildId, guildId), eq(marketCandle.period, period), lte(marketCandle.bucket, bucket)))
    .orderBy(desc(marketCandle.bucket))
    .limit(1);

  if (last && last.bucket.getTime() === bucket.getTime()) {
    await tx
      .update(marketCandle)
      .set({ high: Math.max(last.high, price), low: Math.min(last.low, price), close: price, volume: last.volume + volume })
      .where(and(eq(marketCandle.guildId, guildId), eq(marketCandle.period, period), eq(marketCandle.bucket, bucket)));
  } else {
    const open = last?.close ?? price;
    await tx
      .insert(marketCandle)
      .values({ guildId, period, bucket, open, high: Math.max(open, price), low: Math.min(open, price), close: price, volume });
  }
}
