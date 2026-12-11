/**
 * How long the periodic write-behind jobs take as the number of active members per minute grows.
 * Run from apps/bot: bun test/load/flush-bench.ts [rttMs]
 */
import { guildName, memberName, seedWorld } from "./seed.ts";
import { createWorld, resetData } from "./world.ts";

const rtt = Number(process.argv[2] ?? 10);
console.log = () => undefined;
const out = (text: string) => process.stdout.write(`${text}\n`);
const world = await createWorld(0);
await resetData(world.admin);
await seedWorld(world, { guilds: 1, membersPerGuild: 3000 });
const { activityTracker, phaethonTracker, progressService, activityService, phaethonService } = world.context;
const guild = guildName(0);
const facts = { characters: 40, isReply: false, attachments: 0, mentions: 0 };

out(`RTT ${rtt} ms. Cost of one periodic flush when N distinct members were active during the minute`);
out("N members | activity+phaethon flush       | progress flush (per member)");

const record = (members: number) => {
  const now = new Date();

  for (let i = 0; i < members; i += 1) {
    const member = memberName(i);
    activityTracker.recordMessage(guild, member, `channel-${i % 8}`, now, facts);
    phaethonTracker.recordMessageHour(guild, member, now);
    phaethonTracker.recordInteraction(guild, member, memberName((i + 1) % members), now, { replies: 1 });
    progressService.note(guild, member, "messages");
  }
};

for (const members of [25, 100, 300]) {
  // First pass unlocks the "first message" achievements (paid once per member); only the second pass is the steady state.
  world.proxy.setRttMs(0);
  record(members);
  await activityService.flush();
  await phaethonService.flush();
  await progressService.flush();
  record(members);
  world.proxy.setRttMs(rtt);
  let before = world.proxy.roundTrips();
  let started = performance.now();
  await activityService.flush();
  await phaethonService.flush();
  const activity = { trips: world.proxy.roundTrips() - before, ms: performance.now() - started };

  before = world.proxy.roundTrips();
  started = performance.now();
  await progressService.flush();
  const progress = { trips: world.proxy.roundTrips() - before, ms: performance.now() - started };
  out(
    `${String(members).padStart(9)} | ${String(activity.trips).padStart(4)} trips ${activity.ms.toFixed(0).padStart(6)} ms    | ${String(progress.trips).padStart(6)} trips ${progress.ms.toFixed(0).padStart(7)} ms  (${(progress.trips / members).toFixed(1)} trips/member)`,
  );
}

process.exit(0);
