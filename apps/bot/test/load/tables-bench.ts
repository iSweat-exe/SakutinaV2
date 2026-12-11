/**
 * Activity (shared casino tables): what the bot sends over WebSocket and asks the bank while rooms are populated.
 * Run from apps/bot:  bun test/load/tables-bench.ts [rooms] [playersPerRoom]
 */
import type { ServerMessage } from "@sakutina/activity-protocol";

import { EconomyError } from "@/domain/economy/economy-error.ts";
import { defaultRoomOptions, TableRegistry, type TableBank } from "@/tables/table-room.ts";

const rooms = Number(process.argv[2] ?? 5);
const players = Number(process.argv[3] ?? 8);
const out = (text: string) => process.stdout.write(`${text}\n`);

let walletCalls = 0;
let bankCalls = 0;
const bank: TableBank = {
  limits: async () => ({ enabled: true, min: 10, max: 500 }),
  wallet: async () => {
    walletCalls += 1;
    return 10_000;
  },
  stake: async () => {
    bankCalls += 1;
  },
  double: async () => {
    bankCalls += 1;
  },
  pay: async () => {
    bankCalls += 1;
  },
  refund: async () => {
    bankCalls += 1;
  },
};
void EconomyError;

const registry = new TableRegistry(bank, defaultRoomOptions(Math.random));
const stats = { messages: 0, bytes: 0, byType: new Map<string, { count: number; bytes: number }>() };
const ids: { room: ReturnType<TableRegistry["room"]>; member: string }[] = [];

const join = async () => {
  for (let r = 0; r < rooms; r += 1) {
    for (let p = 0; p < players; p += 1) {
      const member = `${r}-${p}`;
      const room = registry.room("guild", `channel-${r}`);
      await room.join(member, `Player ${member}`, {
        send: (message: ServerMessage) => {
          const text = JSON.stringify(message);
          stats.messages += 1;
          stats.bytes += text.length;
          const entry = stats.byType.get(message.type) ?? { count: 0, bytes: 0 };
          entry.count += 1;
          entry.bytes += text.length;
          stats.byType.set(message.type, entry);
        },
      });
      ids.push({ room, member });
    }
  }
};

const cpu0 = process.cpuUsage();
const t0 = performance.now();
await join();
const joinMs = performance.now() - t0;
out(
  `joined ${rooms * players} players in ${rooms} rooms: ${joinMs.toFixed(0)} ms, ${stats.messages} messages, ${(stats.bytes / 1024).toFixed(0)} KiB sent while joining (${(stats.bytes / (rooms * players) / 1024).toFixed(1)} KiB per join)`,
);

// Idle lobby for 10 s: only the 3 s wallet sync runs.
stats.messages = 0;
stats.bytes = 0;
walletCalls = 0;
await new Promise((resolve) => setTimeout(resolve, 10_000));
out(
  `idle 10 s: ${(walletCalls / 10).toFixed(1)} wallet reads/s, ${(stats.messages / 10).toFixed(1)} msgs/s, ${(stats.bytes / 10 / 1024).toFixed(1)} KiB/s`,
);

// Every player reacts with an emoji as fast as the room allows (one per 400 ms), the usual lobby chatter.
stats.messages = 0;
stats.bytes = 0;
stats.byType.clear();
const spam = setInterval(() => {
  for (const { room, member } of ids) void room.handle(member, { type: "react", emoji: "🔥" } as never);
}, 400);
const cpu1 = process.cpuUsage();
const t1 = performance.now();
await new Promise((resolve) => setTimeout(resolve, 10_000));
clearInterval(spam);
const wall = performance.now() - t1;
const cpu = process.cpuUsage(cpu1);
out(
  `emoji spam 10 s: ${(stats.messages / 10).toFixed(0)} msgs/s, ${(stats.bytes / 10 / 1024).toFixed(0)} KiB/s out (${((stats.bytes / 10 / 1024 / 1024) * 8).toFixed(1)} Mbit/s), cpu ${(((cpu.user + cpu.system) / 1000 / wall) * 100).toFixed(0)} %`,
);
for (const [type, entry] of [...stats.byType.entries()].sort((a, b) => b[1].bytes - a[1].bytes)) {
  out(`  ${type.padEnd(8)} ${String(entry.count).padStart(6)} msgs  avg ${(entry.bytes / entry.count).toFixed(0)} B`);
}
void cpu0;
await registry.abortAll().catch(() => undefined);
process.exit(0);
