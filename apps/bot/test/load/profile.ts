/**
 * Cost of one action when nothing else runs: database round trips, wall time at a given network latency, and the
 * time before Discord receives the first answer (the 3 s deadline). Run: bun test/load/profile.ts [rttMs]
 */
import { interactionCreate } from "@/discord/events/interaction-create.ts";
import { messageCreate } from "@/discord/events/message-create.ts";
import { createRestMeter, fakeCommand, fakeMessage } from "./discord-fakes.ts";
import { OPS } from "./ops.ts";
import { guildName, memberName, seedWorld } from "./seed.ts";
import { createWorld, resetData } from "./world.ts";

const rtt = Number(process.argv[2] ?? 5);
const logs: Record<string, number> = {};
const problems: string[] = [];
console.log = (line?: unknown) => {
  try {
    const entry = JSON.parse(String(line)) as { level?: string; message?: string; error?: string; interaction?: string };
    const level = entry.level ?? "raw";
    logs[level] = (logs[level] ?? 0) + 1;

    if (level === "error" || level === "warn") {
      problems.push(`${level}: ${entry.message} ${entry.interaction ?? ""} ${entry.error ?? ""}`);
    }
  } catch {
    logs.raw = (logs.raw ?? 0) + 1;
  }
};
const out = (text: string) => process.stdout.write(`${text}\n`);

const world = await createWorld(0);
await resetData(world.admin);
await seedWorld(world, { guilds: 1, membersPerGuild: Number(process.env.MEMBERS ?? 200), days: Number(process.env.DAYS ?? 7) });
world.proxy.setRttMs(rtt);
const guild = guildName(0);
const meter = createRestMeter(70, 0);
const rows: string[] = [];

const measure = async (name: string, run: () => Promise<void>) => {
  const before = world.proxy.roundTrips();
  const started = performance.now();
  let error = "";
  await run().catch((cause: unknown) => (error = cause instanceof Error ? cause.message : String(cause)));
  const trips = world.proxy.roundTrips() - before;

  return { name, trips, ms: performance.now() - started, error };
};

const only = process.env.ONLY?.split(",");

for (const op of Object.values(OPS).filter((candidate) => !only || only.includes(candidate.name))) {
  const results: Awaited<ReturnType<typeof measure>>[] = [];
  let trace = null as ReturnType<typeof fakeCommand>["trace"] | null;

  // First call warms caches (settings), second is the steady state members see.
  for (let i = 0; i < 2; i += 1) {
    const { interaction, trace: t } = fakeCommand(meter, guild, memberName(10 + i), op.spec, { admin: op.admin });
    trace = t;
    results.push(await measure(op.name, async () => void (await interactionCreate.execute(world.context, interaction))));
  }

  const steady = results[1]!;
  const ack = trace?.ackedAt === null || !trace ? NaN : trace.ackedAt - trace.startedAt;
  rows.push(
    `${op.name.padEnd(22)} trips=${String(steady.trips).padStart(3)} wall=${steady.ms.toFixed(0).padStart(5)}ms ack=${Number.isNaN(ack) ? "  -  " : `${ack.toFixed(0)}ms`.padStart(6)} rest=${trace?.restCalls}${steady.error ? `  ERROR: ${steady.error}` : ""}`,
  );
}

const messageTrips: number[] = [];
for (let i = 0; i < 6; i += 1) {
  const before = world.proxy.roundTrips();
  await messageCreate.execute(world.context, fakeMessage(meter, guild, memberName(20 + (i % 3))));
  messageTrips.push(world.proxy.roundTrips() - before);
}
rows.push(`message (6 consecutive, 3 members): trips per message = ${messageTrips.join(",")}`);
out(`RTT ${rtt} ms\n${rows.join("\n")}\nlogs: ${JSON.stringify(logs)}\n${problems.join("\n")}`);
await world.close();
process.exit(0);
