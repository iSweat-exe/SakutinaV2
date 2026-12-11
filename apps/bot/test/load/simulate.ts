/**
 * Load simulation of the bot's real handlers and services against a real PostgreSQL behind a latency proxy.
 * Run from apps/bot:  bun test/load/simulate.ts <scenario> [rttMs]
 * Scenarios: commands | chat | hot-guild | spike | peak-day | flush | rtt-sweep
 */
import { createRestMeter } from "./discord-fakes.ts";
import * as engine from "./engine.ts";
import { formatReports, runScenario, zipf, type Step, type Stream } from "./engine.ts";
import { OPS } from "./ops.ts";
import { guildName, seedWorld } from "./seed.ts";
import { createWorld, resetData } from "./world.ts";

const scenario = process.argv[2] ?? "commands";
const rtt = Number(process.argv[3] ?? 10);
const logs: Record<string, number> = {};
const samplesOfLogs: string[] = [];
console.log = (line?: unknown) => {
  if (closing) return;
  try {
    const entry = JSON.parse(String(line)) as { level?: string; message?: string; error?: string };
    const level = entry.level ?? "raw";
    logs[level] = (logs[level] ?? 0) + 1;

    if (
      (level === "error" || level === "warn") &&
      samplesOfLogs.length < 8 &&
      !samplesOfLogs.some((known) => known.includes(entry.message ?? ""))
    ) {
      samplesOfLogs.push(`${level}: ${entry.message} ${entry.error ?? ""}`.slice(0, 200));
    }
  } catch {
    logs.raw = (logs.raw ?? 0) + 1;
  }
};
let closing = false;
const out = (text: string) => process.stdout.write(`${text}\n`);

/** Share of each command in a day of ordinary traffic (before the admin tail). */
const COMMAND_MIX: readonly (readonly [string, number])[] = [
  ["economy.balance", 14],
  ["economy.work", 12],
  ["economy.daily", 6],
  ["economy.deposit", 3],
  ["economy.withdraw", 2],
  ["economy.history", 3],
  ["economy.pay", 2],
  ["casino.slots", 8],
  ["casino.coinflip", 5],
  ["casino.dice", 3],
  ["casino.wheel", 2],
  ["casino.plinko", 2],
  ["casino.roulette", 3],
  ["market.view", 3],
  ["shop.view", 4],
  ["player.inventory", 3],
  ["me.stats", 5],
  ["me.xp", 4],
  ["me.achievements", 2],
  ["me.quests", 2],
  ["server.leaderboard", 5],
  ["server.treasury", 2],
  ["server.info", 1],
  ["social.top", 1],
  ["bot.help", 1],
  ["info.ping", 1],
  ["server.stats", 0.7],
  ["server.inactive", 0.5],
  ["phaethon.profile", 0.5],
  ["phaethon.activity", 0.3],
];

const GUILDS = 30;
const MEMBERS = 500;
/** A handful of very large servers and a long tail of small ones. */
const bigGuildSkew = () => zipf(GUILDS, 1.0);
const anyMember = () => zipf(MEMBERS, 0.9);

function commandStreams(guild: () => number, mix = COMMAND_MIX): Stream[] {
  return mix.map(([name, weight]) => ({
    name: `cmd:${name}`,
    weight,
    kind: "command",
    op: OPS[name]!,
    guild,
    member: anyMember,
  }));
}

const messageStream = (weight: number, guild: () => number): Stream => ({
  name: "message",
  weight,
  kind: "message",
  guild,
  member: anyMember,
});

const ramp = (rates: readonly number[], seconds: number): Step[] => rates.map((rate) => ({ label: `${rate}/s`, seconds, rate }));

async function boot(guilds = GUILDS, members = MEMBERS) {
  const world = await createWorld(0);
  await resetData(world.admin);
  await seedWorld(world, { guilds, membersPerGuild: members });
  world.proxy.setRttMs(rtt);
  world.guilds.ids = Array.from({ length: guilds }, (_, index) => guildName(index));

  return world;
}

const meter = createRestMeter(70, 0.5);

async function commands(): Promise<void> {
  // 1 command in 12 arrivals is a command; the rest are chat messages (a community writes far more than it plays).
  const world = await boot();
  const streams = [...commandStreams(bigGuildSkew), messageStream(11 * COMMAND_MIX.reduce((sum, [, w]) => sum + w, 0), bigGuildSkew)];
  const reports = await runScenario(
    world,
    meter,
    streams,
    ramp(process.env.RATES ? process.env.RATES.split(",").map(Number) : [6, 12, 18, 24, 36], 20),
    { jobs: JOBS },
  );
  out(formatReports(`commands+chat mix (1 command : 11 messages), ${GUILDS} guilds, RTT ${rtt} ms`, reports, breakdown()));
  closing = true;
  await world.close();
}

async function chat(): Promise<void> {
  const world = await boot();
  const reports = await runScenario(world, meter, [messageStream(1, bigGuildSkew)], ramp([10, 20, 40, 80, 160], 20), { jobs: JOBS });
  out(formatReports(`chat only (messages/s), ${GUILDS} guilds, RTT ${rtt} ms`, reports, engine.formatJobs()));
  closing = true;
  await world.close();
}

async function hotGuild(): Promise<void> {
  const world = await boot(1, 2000);
  const casino = [
    "economy.work",
    "economy.daily",
    "casino.slots",
    "casino.coinflip",
    "casino.dice",
    "casino.wheel",
    "casino.plinko",
    "casino.roulette",
    "economy.balance",
  ];
  const mix = casino.map((name) => [name, name === "economy.balance" ? 4 : 5] as const);
  const streams = commandStreams(() => 0, mix);
  const reports = await runScenario(world, meter, streams, ramp([2, 5, 10, 20, 40, 80], 12));
  out(formatReports(`ONE guild, economy+casino commands only, RTT ${rtt} ms`, reports));
  closing = true;
  await world.close();
}

async function spike(): Promise<void> {
  // A giveaway or an event announcement: everyone runs /daily in the same few seconds, on one server, on top of normal traffic.
  const world = await boot(10, 1500);
  const base = [...commandStreams(bigGuildSkew), messageStream(11 * COMMAND_MIX.reduce((sum, [, w]) => sum + w, 0), bigGuildSkew)];
  const burst: Stream[] = [
    {
      name: "cmd:economy.daily",
      weight: 1,
      kind: "command",
      op: OPS["economy.daily"]!,
      guild: () => 0,
      member: (_g) => Math.floor(Math.random() * 1500),
    },
  ];
  const steps: Step[] = [{ label: "normal 24/s", seconds: 10, rate: 24 }];
  const reports = await runScenario(world, meter, base, steps);
  // 300 members hit the same command within ~2 s.
  const spikeReports = await runScenario(
    world,
    meter,
    burst,
    [
      { label: "spike 150/s x2s", seconds: 2, rate: 150 },
      { label: "after 24/s", seconds: 10, rate: 24 },
    ],
    { drainSeconds: 60 },
  );
  out(formatReports(`giveaway spike on one guild (300 /daily in 2 s), RTT ${rtt} ms`, [...reports, ...spikeReports]));
  closing = true;
  await world.close();
}

const JOBS = [
  { name: "flush activity+phaethon (60 s)", everyMs: 60_000 },
  { name: "flush progress (60 s)", everyMs: 60_000 },
  { name: "panel poll (5 s)", everyMs: 5_000 },
];

function breakdown(): string {
  return `${engine.formatJobs()}\nper command (ack ms): ${engine.lastBreakdown
    .slice(0, 12)
    .map((row) => `${row.name} n=${row.count} p50=${row.p50.toFixed(0)} p95=${row.p95.toFixed(0)} max=${row.max.toFixed(0)}`)
    .join("\n  ")}`;
}

async function blast(): Promise<void> {
  // One guild is hammered with casino bets beyond what its row lock can serve; everyone else behaves normally.
  const world = await boot(10, 800);
  const calm = COMMAND_MIX.filter(([name]) => !name.startsWith("me.quests") && !name.startsWith("me.achievements"));
  const quiet = [
    ...commandStreams(() => 1 + Math.floor(Math.random() * 9), calm).map((stream) => ({
      ...stream,
      name: `cmd:victims/${stream.name.slice(4)}`,
    })),
    { ...messageStream(11 * calm.reduce((sum, [, w]) => sum + w, 0), () => 1 + Math.floor(Math.random() * 9)), name: "message:victims" },
  ];
  const quietWeight = calm.reduce((sum, [, w]) => sum + w, 0) * 12;
  // 14 hot-guild commands per second against 12 quiet arrivals per second.
  const hotMix = [
    ["casino.slots", 1],
    ["casino.coinflip", 1],
    ["economy.work", 1],
  ] as const;
  const hot = commandStreams(() => 0, hotMix).map((stream) => ({
    ...stream,
    name: `cmd:hot/${stream.name.slice(4)}`,
    weight: (quietWeight * 14) / 12 / 3,
  }));
  const baseline = await runScenario(world, meter, quiet, [{ label: "victims alone 12/s", seconds: 20, rate: 12 }]);
  const baseVictims = engine.lastSamples.filter((sample) => sample.stream.startsWith("cmd:victims"));
  const mixed = await runScenario(world, meter, [...quiet, ...hot], [{ label: "+ hot guild", seconds: 40, rate: 12 + 14 }], {
    drainSeconds: 60,
  });
  const group = (prefix: string, samples: readonly engine.Sample[]) => {
    const acks = samples
      .filter((sample) => sample.stream.startsWith(prefix))
      .map((sample) => sample.ackMs ?? 99_999)
      .sort((a, b) => a - b);
    const at = (q: number) => acks[Math.min(acks.length - 1, Math.floor(q * acks.length))] ?? 0;

    return `${prefix.padEnd(14)} n=${acks.length} p50=${at(0.5).toFixed(0)}ms p95=${at(0.95).toFixed(0)}ms >3s=${((acks.filter((value) => value > 3000).length / Math.max(1, acks.length)) * 100).toFixed(0)}%`;
  };
  out(
    formatReports(
      `blast radius: hot guild vs 9 quiet guilds, RTT ${rtt} ms`,
      [...baseline, ...mixed],
      `  victims alone : ${group("cmd:victims", baseVictims)}\n  with hot guild: ${group("cmd:victims", engine.lastSamples)}\n  hot guild     : ${group("cmd:hot", engine.lastSamples)}`,
    ),
  );
  closing = true;
  await world.close();
}

async function peakDay(): Promise<void> {
  // A day compressed to 20 s per phase: quiet night, lunch bump, evening peak and its tail. Rates are arrivals per second
  // across every guild (1 command for 11 messages); the evening peak is the capacity limit measured by `commands`.
  const world = await boot();
  const streams = [...commandStreams(bigGuildSkew), messageStream(11 * COMMAND_MIX.reduce((sum, [, w]) => sum + w, 0), bigGuildSkew)];
  const day: Step[] = [
    { label: "night 03h", seconds: 20, rate: 3 },
    { label: "morning 09h", seconds: 20, rate: 8 },
    { label: "lunch 13h", seconds: 20, rate: 16 },
    { label: "afternoon 16h", seconds: 20, rate: 14 },
    { label: "evening 19h", seconds: 20, rate: 24 },
    { label: "PEAK 21h", seconds: 20, rate: 36 },
    { label: "post-peak 23h", seconds: 20, rate: 18 },
    { label: "late 01h", seconds: 20, rate: 6 },
  ];
  const reports = await runScenario(world, meter, streams, day, { jobs: JOBS });
  out(formatReports(`a day (compressed), ${GUILDS} guilds, RTT ${rtt} ms`, reports, breakdown()));
  closing = true;
  await world.close();
}

const scenarios: Record<string, () => Promise<void>> = { commands, chat, "hot-guild": hotGuild, spike, blast, "peak-day": peakDay };

const run = scenarios[scenario];

if (!run) {
  out(`unknown scenario ${scenario}; choose one of ${Object.keys(scenarios).join(", ")}`);
  process.exit(1);
}

await run();
out(`logs: ${JSON.stringify(logs)}`);
for (const line of samplesOfLogs) out(`  ${line}`);
process.exit(0);
