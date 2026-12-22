import { expect, test } from "bun:test";
import type { Guild, GuildAuditLogsEntry } from "discord.js";

import { guildAuditLogEntryCreate } from "@/discord/events/guild-audit-log-entry-create.ts";
import { events } from "@/discord/events/index.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";

test("guildAuditLogEntryCreate est enregistré dans la liste des événements", () => {
  expect(events).toContain(guildAuditLogEntryCreate);
});

test("chaque entrée du journal d'audit est confiée à l'anti-nuke, avec son serveur", async () => {
  const seen: unknown[] = [];
  const context = { antiNuke: { onAuditEntry: async (...args: unknown[]) => void seen.push(...args) } } as unknown as HandlerContext;
  const guild = { id: "guild" } as unknown as Guild;
  const entry = { id: "entry" } as unknown as GuildAuditLogsEntry;

  await guildAuditLogEntryCreate.execute(context, entry, guild);

  expect(seen).toEqual([guild, entry]);
});
