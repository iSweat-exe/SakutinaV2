/**
 * Why one busy guild stalls the bot, and what a single-round-trip transaction changes. Many clients update the SAME row
 * (like a guild's treasury): the current multi-statement transaction against one server-side function call.
 * Run from apps/bot: bun test/load/lock-bench.ts [rttMs] [pool]
 */
import postgres from "postgres";

import { startLatencyProxy } from "./latency-proxy.ts";
import { PG_PORT } from "./world.ts";

const rtt = Number(process.argv[2] ?? 10);
const pool = Number(process.argv[3] ?? 5);
const out = (text: string) => process.stdout.write(`${text}\n`);
const admin = postgres(`postgres://postgres@127.0.0.1:${PG_PORT}/sakutina`, { max: 1, onnotice: () => undefined });
await admin.unsafe(`
  DROP TABLE IF EXISTS bench_pool, bench_account, bench_ledger CASCADE;
  CREATE TABLE bench_pool (guild text PRIMARY KEY, reserve bigint NOT NULL DEFAULT 0, casino bigint NOT NULL DEFAULT 0);
  CREATE TABLE bench_account (guild text, member text, wallet bigint NOT NULL DEFAULT 1000000, PRIMARY KEY (guild, member));
  CREATE TABLE bench_ledger (seq bigserial PRIMARY KEY, guild text, member text, amount bigint, key text UNIQUE);
  INSERT INTO bench_pool VALUES ('g', 0, 0);
  CREATE OR REPLACE FUNCTION bench_bet(p_guild text, p_member text, p_amount bigint, p_key text) RETURNS bigint LANGUAGE plpgsql AS $$
  DECLARE w bigint;
  BEGIN
    INSERT INTO bench_account (guild, member) VALUES (p_guild, p_member) ON CONFLICT DO NOTHING;
    SELECT wallet INTO w FROM bench_account WHERE guild = p_guild AND member = p_member FOR UPDATE;
    PERFORM 1 FROM bench_ledger WHERE key = p_key;
    PERFORM 1 FROM bench_pool WHERE guild = p_guild FOR UPDATE;
    UPDATE bench_account SET wallet = wallet - p_amount WHERE guild = p_guild AND member = p_member;
    INSERT INTO bench_ledger (guild, member, amount, key) VALUES (p_guild, p_member, -p_amount, p_key);
    UPDATE bench_pool SET reserve = reserve + p_amount, casino = casino + 1 WHERE guild = p_guild;
    RETURN w - p_amount;
  END $$;
`);

const proxy = startLatencyProxy({ listenPort: 55434, targetPort: PG_PORT, rttMs: rtt });
const sql = postgres(`postgres://postgres@127.0.0.1:55434/sakutina`, { max: pool, prepare: false, onnotice: () => undefined });

async function run(label: string, bet: (member: string, key: string) => Promise<unknown>): Promise<void> {
  const latencies: number[] = [];
  const end = performance.now() + 10_000;
  const before = proxy.roundTrips();
  let counter = 0;

  await Promise.all(
    Array.from({ length: 40 }, async (_, client) => {
      while (performance.now() < end) {
        const started = performance.now();
        await bet(`m${client}`, `${label}-${client}-${(counter += 1)}`);
        latencies.push(performance.now() - started);
      }
    }),
  );

  latencies.sort((a, b) => a - b);
  out(
    `${label.padEnd(34)} ${(latencies.length / 10).toFixed(1).padStart(7)} bets/s on ONE guild   p50 ${latencies[Math.floor(latencies.length / 2)]!.toFixed(0).padStart(5)} ms  p95 ${latencies[Math.floor(latencies.length * 0.95)]!.toFixed(0).padStart(5)} ms   ${((proxy.roundTrips() - before) / latencies.length).toFixed(1)} round trips/bet`,
  );
}

out(`RTT ${rtt} ms, pool ${pool}, 40 concurrent players on the same guild`);
await run("current: 11-statement transaction", (member, key) =>
  sql.begin(async (tx) => {
    await tx`INSERT INTO bench_account (guild, member) VALUES ('g', ${member}) ON CONFLICT DO NOTHING`;
    await tx`SELECT wallet FROM bench_account WHERE guild = 'g' AND member = ${member} FOR UPDATE`;
    await tx`SELECT 1 FROM bench_ledger WHERE key = ${key}`;
    await tx`SELECT * FROM bench_pool WHERE guild = 'g' FOR UPDATE`;
    await tx`UPDATE bench_account SET wallet = wallet - 10 WHERE guild = 'g' AND member = ${member}`;
    await tx`INSERT INTO bench_ledger (guild, member, amount, key) VALUES ('g', ${member}, -10, ${key})`;
    await tx`UPDATE bench_pool SET reserve = reserve + 10 WHERE guild = 'g'`;
    await tx`UPDATE bench_pool SET casino = casino + 1 WHERE guild = 'g'`;
    await tx`SELECT 1`;
  }),
);
await run("one server-side function call", (member, key) => sql`SELECT bench_bet('g', ${member}, 10, ${key})`);
proxy.stop();
await sql.end({ timeout: 2 });
await admin.unsafe("DROP TABLE bench_pool, bench_account, bench_ledger CASCADE; DROP FUNCTION bench_bet(text, text, bigint, text)");
await admin.end();
process.exit(0);
