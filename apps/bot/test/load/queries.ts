/** Prints the SQL statements one action sends (read from PostgreSQL's own log). Run from apps/bot: bun test/load/queries.ts */
import { interactionCreate } from "@/discord/events/interaction-create.ts";
import { messageCreate } from "@/discord/events/message-create.ts";
import { createRestMeter, fakeCommand, fakeMessage } from "./discord-fakes.ts";
import { OPS } from "./ops.ts";
import { guildName, memberName, seedWorld } from "./seed.ts";
import { createWorld, resetData } from "./world.ts";

console.log = () => undefined;
const world = await createWorld(0);
await resetData(world.admin);
await seedWorld(world, { guilds: 1, membersPerGuild: 50 });
await world.admin.unsafe("ALTER SYSTEM SET log_statement = 'all'");
await world.admin.unsafe("SELECT pg_reload_conf()");
await new Promise((resolve) => setTimeout(resolve, 500));
const meter = createRestMeter(0, 0);
const guild = guildName(0);
const mark = async (label: string) => {
  await world.admin`SELECT ${`@@${label}`}::text`;
};

// Warm every cache first so only the steady-state statements remain.
for (const name of ["economy.work", "casino.slots", "economy.daily", "economy.balance"]) {
  await interactionCreate.execute(world.context, fakeCommand(meter, guild, memberName(1), OPS[name]!.spec).interaction);
}
await messageCreate.execute(world.context, fakeMessage(meter, guild, memberName(1)));
await new Promise((resolve) => setTimeout(resolve, 200));
// The pool keeps its sessions: a fresh set_config is needed so the log marks reach the right connection's output.
await mark("start");
await messageCreate.execute(world.context, fakeMessage(meter, guild, memberName(2)));
await mark("message-end");
await interactionCreate.execute(world.context, fakeCommand(meter, guild, memberName(3), OPS["economy.work"]!.spec).interaction);
await mark("work-end");
await interactionCreate.execute(world.context, fakeCommand(meter, guild, memberName(4), OPS["casino.slots"]!.spec).interaction);
await mark("slots-end");
await world.admin.unsafe("ALTER SYSTEM RESET log_statement");
await world.admin.unsafe("SELECT pg_reload_conf()");
process.exit(0);
