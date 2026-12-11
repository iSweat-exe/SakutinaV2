/**
 * CPU the handlers burn on their own (in-memory stores: no database, no network), to project what a small Render
 * instance can carry. Run from apps/bot: bun test/load/cpu-bench.ts
 */
import { interactionCreate } from "@/discord/events/interaction-create.ts";
import { messageCreate } from "@/discord/events/message-create.ts";
import { createContext } from "../support/fakes.ts";
import { createRestMeter, fakeCommand, fakeMessage } from "./discord-fakes.ts";
import { OPS } from "./ops.ts";

console.log = () => undefined;
const out = (text: string) => process.stdout.write(`${text}\n`);
const { context } = createContext();
const meter = createRestMeter(0, 0);
const microseconds = (usage: NodeJS.CpuUsage) => usage.user + usage.system;

async function measure(label: string, count: number, run: (index: number) => Promise<unknown>): Promise<number> {
  for (let i = 0; i < 2000; i += 1) await run(i);
  Bun.gc(true);
  const before = process.cpuUsage();
  const started = performance.now();

  for (let i = 0; i < count; i += 1) await run(i);

  const cpu = microseconds(process.cpuUsage(before)) / count;
  out(
    `${label.padEnd(28)} ${cpu.toFixed(0).padStart(6)} us CPU per call   (${(((performance.now() - started) / count) * 1000).toFixed(0)} us wall)`,
  );

  return cpu;
}

const message = await measure("message (chat, XP gated)", 30_000, (i) =>
  Promise.resolve(messageCreate.execute(context, fakeMessage(meter, "guild", `${100_000 + (i % 3000)}`))),
);
const names = ["economy.balance", "economy.work", "casino.slots", "me.stats", "server.leaderboard", "shop.view"];
const commandCosts: number[] = [];

for (const name of names) {
  commandCosts.push(
    await measure(`/${name.replace(".", " ")}`, 8_000, (i) =>
      Promise.resolve(
        interactionCreate.execute(context, fakeCommand(meter, "guild", `${100_000 + (i % 500)}`, OPS[name]!.spec).interaction),
      ),
    ),
  );
}

const command = commandCosts.reduce((sum, value) => sum + value, 0) / commandCosts.length;
out("");
out("Handler-only capacity of one CPU core: " + `${Math.floor(1e6 / message)} messages/s or ${Math.floor(1e6 / command)} commands/s`);

for (const [label, share] of [
  ["Render free (0.1 vCPU)", 0.1],
  ["Render starter (0.5 vCPU)", 0.5],
  ["1 vCPU", 1],
] as const) {
  out(
    `  ${label.padEnd(26)} ${Math.floor((share * 1e6) / message)} msg/s  or  ${Math.floor((share * 1e6) / command)} cmd/s  (before discord.js gateway parsing and the pg driver)`,
  );
}

process.exit(0);
