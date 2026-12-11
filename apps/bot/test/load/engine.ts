import { monitorEventLoopDelay } from "node:perf_hooks";

import { interactionCreate } from "@/discord/events/interaction-create.ts";
import { messageCreate } from "@/discord/events/message-create.ts";
import { fakeCommand, fakeMessage, INTERACTION_DEADLINE_MS, type RestMeter } from "./discord-fakes.ts";
import type { Op } from "./ops.ts";
import { guildName, memberName } from "./seed.ts";
import type { World } from "./world.ts";

/** One kind of traffic: a share of the arrivals, who sends it and where. */
export type Stream = Readonly<{
  name: string;
  /** Relative share of the arrivals. */
  weight: number;
  kind: "command" | "message";
  op?: Op;
  /** Which guild (index) the arrival lands in. */
  guild: () => number;
  /** Which member (index) acts. */
  member: (guild: number) => number;
}>;

export type Step = Readonly<{ label: string; seconds: number; rate: number }>;

export type Sample = {
  step: number;
  stream: string;
  startedAt: number;
  ackMs: number | null;
  totalMs: number | null;
  expired: boolean;
  failed: boolean;
};

export type StepReport = Readonly<{
  label: string;
  seconds: number;
  offered: number;
  rate: number;
  started: number;
  completed: number;
  /** Interactions that missed Discord's 3 s window, over interactions started in the step. */
  expiredPct: number;
  failedPct: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
  lagP99: number;
  lagMax: number;
  cpuPct: number;
  rssMb: number;
  tripsPerSec: number;
  lockWaiters: number;
  inFlightEnd: number;
  restPerSec: number;
}>;

type SystemSample = Omit<StepReport, "rate" | "started" | "completed" | "expiredPct" | "failedPct" | "p50" | "p95" | "p99" | "max"> &
  Readonly<{ completedAtEnd: number }>;

const quantile = (sorted: readonly number[], q: number) =>
  sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;

/** Poisson draw by inversion for small means, normal approximation for large ones. */
function poisson(mean: number): number {
  if (mean > 30) {
    const u = Math.random() || 1e-9;
    const v = Math.random();

    return Math.max(0, Math.round(mean + Math.sqrt(mean) * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)));
  }

  const limit = Math.exp(-mean);
  let count = 0;
  let product = Math.random();

  while (product > limit) {
    count += 1;
    product *= Math.random();
  }

  return count;
}

/** Zipf-like pick: a few members account for most of the traffic, as in a real community. */
export const zipf = (size: number, skew = 1.1) => Math.min(size - 1, Math.floor(size * Math.pow(Math.random(), skew * 2.2)));

export async function runScenario(
  world: World,
  meter: RestMeter,
  streams: readonly Stream[],
  steps: readonly Step[],
  options: Readonly<{ drainSeconds?: number; jobs?: readonly Readonly<{ name: string; everyMs: number }>[] }> = {},
): Promise<StepReport[]> {
  const samples: Sample[] = [];
  const totalWeight = streams.reduce((sum, stream) => sum + stream.weight, 0);
  let inFlight = 0;
  const systems: SystemSample[] = [];
  const delay = monitorEventLoopDelay({ resolution: 5 });

  const pick = (): Stream => {
    let roll = Math.random() * totalWeight;

    for (const stream of streams) {
      roll -= stream.weight;

      if (roll <= 0) return stream;
    }

    return streams[0]!;
  };

  const launch = (stepIndex: number) => {
    const stream = pick();
    const guild = stream.guild();
    const member = stream.member(guild);
    const sample: Sample = {
      step: stepIndex,
      stream: stream.name,
      startedAt: performance.now(),
      ackMs: null,
      totalMs: null,
      expired: false,
      failed: false,
    };
    samples.push(sample);
    inFlight += 1;

    if (stream.kind === "message") {
      const started = performance.now();
      const message = fakeMessage(meter, guildName(guild), memberName(member), { channelId: `channel-${Math.floor(Math.random() * 8)}` });
      void Promise.resolve(messageCreate.execute(world.context, message))
        .catch(() => (sample.failed = true))
        .finally(() => {
          sample.totalMs = performance.now() - started;
          inFlight -= 1;
        });

      return;
    }

    const { interaction, trace } = fakeCommand(meter, guildName(guild), memberName(member), stream.op!.spec, { admin: stream.op!.admin });
    void Promise.resolve(interactionCreate.execute(world.context, interaction))
      .catch(() => (sample.failed = true))
      .finally(() => {
        trace.finishedAt = performance.now();
        sample.totalMs = trace.finishedAt - trace.startedAt;
        sample.ackMs = trace.ackedAt === null ? null : trace.ackedAt - trace.startedAt;
        sample.expired = trace.expired || sample.ackMs === null || sample.ackMs > INTERACTION_DEADLINE_MS;
        inFlight -= 1;
      });
  };

  const locks = async () => {
    const [row] = await world.admin<
      { waiting: number }[]
    >`SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE wait_event_type = 'Lock'`;

    return row?.waiting ?? 0;
  };

  // Periodic jobs run alongside the traffic, one run at a time per job (as in `app/background-jobs.ts`).
  const jobTimers = (options.jobs ?? []).map((job) => {
    const stats = { runs: 0, skipped: 0, totalMs: 0, maxMs: 0, failed: 0 };
    jobStats.set(job.name, stats);
    let busy = false;

    return setInterval(() => {
      if (busy) {
        stats.skipped += 1;
        return;
      }

      busy = true;
      const started = performance.now();
      void Promise.resolve(world.jobs[job.name]?.())
        .catch(() => (stats.failed += 1))
        .finally(() => {
          const took = performance.now() - started;
          stats.runs += 1;
          stats.totalMs += took;
          stats.maxMs = Math.max(stats.maxMs, took);
          busy = false;
        });
    }, job.everyMs);
  });

  for (const [index, step] of steps.entries()) {
    delay.reset();
    delay.enable();
    const cpuStart = process.cpuUsage();
    const wallStart = performance.now();
    const tripsStart = world.proxy.roundTrips();
    const restStart = Object.values(meter.calls).reduce((sum, value) => sum + value, 0);
    const startedBefore = samples.length;
    let lockWaiters = 0;
    let tick = performance.now();
    const end = tick + step.seconds * 1000;
    const lockTimer = setInterval(() => void locks().then((waiting) => (lockWaiters = Math.max(lockWaiters, waiting))), 500);

    while (tick < end) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      const now = performance.now();
      const arrivals = poisson(step.rate * ((now - tick) / 1000));
      tick = now;

      for (let i = 0; i < arrivals; i += 1) launch(index);
    }

    clearInterval(lockTimer);
    const wall = performance.now() - wallStart;
    const cpu = process.cpuUsage(cpuStart);
    delay.disable();
    const restNow = Object.values(meter.calls).reduce((sum, value) => sum + value, 0);
    systems.push({
      label: step.label,
      offered: step.rate,
      seconds: step.seconds,
      lagP99: delay.percentile(99) / 1e6,
      lagMax: delay.max / 1e6,
      cpuPct: ((cpu.user + cpu.system) / 1000 / wall) * 100,
      rssMb: process.memoryUsage().rss / 1048576,
      tripsPerSec: (world.proxy.roundTrips() - tripsStart) / (wall / 1000),
      lockWaiters,
      inFlightEnd: inFlight,
      restPerSec: (restNow - restStart) / (wall / 1000),
      completedAtEnd: samples.slice(startedBefore).filter((sample) => sample.totalMs !== null).length,
    });
  }

  for (const timer of jobTimers) clearInterval(timer);

  // Let the backlog drain so nothing is silently dropped from the statistics.
  const drainUntil = performance.now() + (options.drainSeconds ?? 30) * 1000;

  while (inFlight > 0 && performance.now() < drainUntil) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const lostAt = performance.now();
  const reports: StepReport[] = systems.map((system, index) => {
    const mine = samples.filter((sample) => sample.step === index);
    const commands = mine.filter((sample) => sample.stream.startsWith("cmd:"));
    // An answer that never came counts as lost: it is reported with the whole wait so far, never dropped.
    const acks = commands.map((sample) => sample.ackMs ?? lostAt - sample.startedAt).sort((a, b) => a - b);
    const expired = commands.filter((sample) => sample.expired || sample.ackMs === null).length;

    return {
      ...system,
      rate: mine.length / system.seconds,
      started: mine.length,
      completed: system.completedAtEnd,
      expiredPct: commands.length ? (expired / commands.length) * 100 : 0,
      failedPct: mine.length ? (mine.filter((sample) => sample.failed).length / mine.length) * 100 : 0,
      p50: quantile(acks, 0.5),
      p95: quantile(acks, 0.95),
      p99: quantile(acks, 0.99),
      max: acks.at(-1) ?? 0,
    };
  });

  const worst = new Map<string, number[]>();

  for (const sample of samples) {
    if (sample.stream.startsWith("cmd:")) {
      const list = worst.get(sample.stream) ?? [];
      list.push(sample.ackMs ?? lostAt - sample.startedAt);
      worst.set(sample.stream, list);
    }
  }

  lastSamples = samples;
  lastBreakdown = [...worst.entries()]
    .map(([name, list]) => {
      const sorted = list.sort((a, b) => a - b);

      return {
        name: name.slice(4),
        count: sorted.length,
        p50: quantile(sorted, 0.5),
        p95: quantile(sorted, 0.95),
        max: sorted.at(-1) ?? 0,
      };
    })
    .sort((a, b) => b.p95 - a.p95);

  return reports;
}

export const jobStats = new Map<string, { runs: number; skipped: number; totalMs: number; maxMs: number; failed: number }>();

export function formatJobs(): string {
  return [...jobStats.entries()]
    .map(
      ([name, stat]) =>
        `  job ${name.padEnd(36)} runs=${stat.runs} skipped(busy)=${stat.skipped} failed=${stat.failed} avg=${stat.runs ? (stat.totalMs / stat.runs).toFixed(0) : 0}ms max=${stat.maxMs.toFixed(0)}ms`,
    )
    .join("\n");
}

/** Every arrival of the last scenario, for ad-hoc grouping by the caller. */
export let lastSamples: readonly Sample[] = [];

/** Per-command latency of the last scenario, slowest first. */
export let lastBreakdown: { name: string; count: number; p50: number; p95: number; max: number }[] = [];

export function formatReports(title: string, reports: readonly StepReport[], extra = ""): string {
  const header =
    "step                 rate/s  done/s  ack p50   p95    p99    max  >3s%  fail%  lag99 lagMax  cpu%  rss  trips/s lockW backlog rest/s";
  const lines = reports.map(
    (r) =>
      `${r.label.padEnd(20)} ${r.rate.toFixed(0).padStart(6)} ${(r.completed / r.seconds).toFixed(0).padStart(7)} ${r.p50.toFixed(0).padStart(7)} ${r.p95.toFixed(0).padStart(6)} ${r.p99.toFixed(0).padStart(6)} ${r.max.toFixed(0).padStart(6)} ${r.expiredPct.toFixed(1).padStart(5)} ${r.failedPct.toFixed(1).padStart(6)} ${r.lagP99.toFixed(0).padStart(6)} ${r.lagMax.toFixed(0).padStart(6)} ${r.cpuPct.toFixed(0).padStart(5)} ${r.rssMb.toFixed(0).padStart(4)} ${r.tripsPerSec.toFixed(0).padStart(7)} ${String(r.lockWaiters).padStart(5)} ${String(r.inFlightEnd).padStart(7)} ${r.restPerSec.toFixed(0).padStart(6)}`,
  );

  return `\n=== ${title} ===\n${header}\n${lines.join("\n")}${extra ? `\n${extra}` : ""}\n`;
}
