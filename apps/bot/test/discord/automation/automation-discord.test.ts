import { expect, test } from "bun:test";

import { PermissionFlagsBits, PermissionsBitField, type Client, GuildMember, Message } from "discord.js";

import { MemoryAutomationStore } from "@/database/in-memory/memory-automation-store.ts";
import { createEffectRunner } from "@/discord/automation/effects.ts";
import { fireKeyword, fireMemberJoin, fireRolesAdded } from "@/discord/automation/hooks.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { MemoryAuditLog } from "@/database/in-memory/memory-audit-log.ts";
import { OriginTracker } from "@/domain/automation/automation-guards.ts";
import { AutomationService } from "@/domain/automation/automation-service.ts";
import type { Automation, EventContext } from "@/domain/automation/automation-types.ts";
import { textOf } from "../../support/panel-text.ts";
import { automation, graph } from "../../domain/automation/fixtures.ts";

type Sent = { components?: unknown[]; allowedMentions?: unknown };

function world(services: unknown = {}) {
  const posted: Sent[] = [];
  const roleCalls: string[] = [];
  const memberRoles = new Set<string>();
  const member = {
    id: "m1",
    displayName: "Ana",
    roles: {
      cache: { has: (id: string) => memberRoles.has(id) },
      add: async (role: { id: string }, reason: string) => void (roleCalls.push(`add:${role.id}:${reason}`), memberRoles.add(role.id)),
      remove: async (role: { id: string }, reason: string) =>
        void (roleCalls.push(`remove:${role.id}:${reason}`), memberRoles.delete(role.id)),
    },
  };
  const role = (id: string, managed: boolean, editable: boolean, permissions = 0n) => ({
    id,
    managed,
    editable,
    permissions: new PermissionsBitField(permissions),
    guild: { id: "g1" },
  });
  const roles = new Map([
    ["r1", role("r1", false, true)],
    ["high", role("high", false, false)],
    ["bot", role("bot", true, true)],
    ["admin", role("admin", false, true, PermissionFlagsBits.Administrator)],
  ]);
  const channel = { isSendable: () => true, send: async (payload: Sent) => void posted.push(payload) };
  const guild = {
    id: "g1",
    name: "Uwu",
    memberCount: 42,
    members: { cache: new Map([["m1", member]]), fetch: async () => member },
    roles: { cache: roles },
    channels: {
      cache: new Map([
        ["c1", channel],
        ["c9", channel],
      ]),
    },
  };
  const client = { guilds: { cache: new Map([["g1", guild]]) } } as unknown as Client;
  const audit = new MemoryAuditLog();
  const origins = new OriginTracker();
  const run = createEffectRunner(client, audit, origins, services as never);
  const found: Automation = automation("a1", "g1", graph({ kind: "member_join" }, []), "Accueil");
  const event: EventContext = { guildId: "g1", kind: "member_join", memberId: "m1", channelId: "c9", fields: { keyword: "faq" }, depth: 0 };

  return { posted, roleCalls, memberRoles, run, found, event, audit, origins };
}

test("send_message : variables remplacées, aucune mention ne notifie", async () => {
  const { posted, run, found, event } = world();

  await run(
    found,
    { action: "send_message", channelId: "c1", text: "Salut {user} / {name} sur {server} ({count}) {channel} {keyword}" },
    event,
  );

  expect(textOf(posted[0] as never)).toContain("Salut <@m1> / Ana sur Uwu (42) <#c9> faq");
  expect(posted[0]?.allowedMentions).toEqual({ parse: [] });
});

test("send_message : « event » vise le salon de l'événement, un salon introuvable est ignoré", async () => {
  const { posted, run, found, event } = world();

  await run(found, { action: "send_message", channelId: "event", text: "ici" }, event);
  await run(found, { action: "send_message", channelId: "absent", text: "nulle part" }, event);
  await run(found, { action: "send_message", channelId: "event", text: "sans salon" }, { ...event, channelId: null });

  expect(posted).toHaveLength(1);
});

test("add_role : donne le rôle avec la raison, une seule fois, et note l'origine pour couper les boucles", async () => {
  const { roleCalls, memberRoles, run, found, event, origins } = world();

  await run(found, { action: "add_role", roleId: "r1" }, { ...event, depth: 1 });
  await run(found, { action: "add_role", roleId: "r1" }, event);

  expect(roleCalls).toEqual(["add:r1:Automatisation : Accueil"]);
  expect(memberRoles.has("r1")).toBe(true);
  expect(origins.take("g1", "m1", "r1", Date.now())).toBe(2);
});

test("add_role : un rôle géré, trop haut pour le bot ou disparu est ignoré sans erreur", async () => {
  const { roleCalls, run, found, event } = world();

  for (const roleId of ["bot", "high", "absent"]) {
    await run(found, { action: "add_role", roleId }, event);
  }

  expect(roleCalls).toEqual([]);
});

test("remove_role : retire le rôle porté, ignore celui qui ne l'est pas", async () => {
  const { roleCalls, memberRoles, run, found, event } = world();

  await run(found, { action: "remove_role", roleId: "r1" }, event);
  memberRoles.add("r1");
  await run(found, { action: "remove_role", roleId: "r1" }, event);

  expect(roleCalls).toEqual(["remove:r1:Automatisation : Accueil"]);
});

test("log : écrit une ligne d'audit sans auteur, avec le membre concerné", async () => {
  const { audit, run, found, event } = world();

  await run(found, { action: "log", text: "Bienvenue noté" }, event);

  const [entry] = await audit.listForGuild("g1", 10);

  expect(entry).toMatchObject({
    action: "automation.log",
    actorId: null,
    targetId: "m1",
    metadata: { automation: "Accueil", text: "Bienvenue noté" },
  });
});

test("send_embed : titre, texte et pied rendus avec les variables du serveur, des valeurs par défaut lisibles", async () => {
  const { posted, run, found, event } = world({ progressService: { jobBoard: async () => ({ jobs: [] }) } });

  await run(
    found,
    {
      action: "send_embed",
      channelId: "c1",
      title: "Bienvenue {name}",
      text: "{server} compte {server.members} membres. {if:server.members>=40|Beau monde|Venez nombreux} {user.job|rien}",
      footer: "Niveau {level}",
      category: "community",
      tone: "success",
      thumbnail: null,
    },
    { ...event, kind: "level_up", fields: { level: 7 } },
  );

  const text = textOf(posted[0] as never);

  expect(text).toContain("Bienvenue Ana");
  expect(text).toContain("Uwu compte 42 membres. Beau monde");
  expect(text).toContain("Niveau 7");
  expect(text).toContain("Beau monde rien");
  expect(posted[0]?.allowedMentions).toEqual({ parse: [] });
});

test("give_coins : paie depuis la réserve par le budget de récompenses, une fois par heure, et journalise", async () => {
  const calls: unknown[][] = [];
  let granted = 50;
  const { run, found, event, audit } = world({
    progressService: { payCoins: async (...args: unknown[]) => (calls.push(args), granted) },
  });

  await run(found, { action: "give_coins", amount: 50, reason: "Merci {server}" }, event);
  granted = 0;
  await run(found, { action: "give_coins", amount: 50, reason: "Refusé" }, event);
  await run(found, { action: "give_coins", amount: 50, reason: "Sans membre" }, { ...event, memberId: null });

  expect(calls).toHaveLength(2);
  expect(calls[0]?.slice(0, 4)).toEqual(["g1", "m1", 50, "automation:a1"]);
  expect(String(calls[0]?.[4])).toMatch(/^automation:a1:m1:\d+$/);
  expect(calls[0]?.[4]).toBe(calls[1]?.[4]);

  const entries = await audit.listForGuild("g1", 10);

  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ action: "automation.reward", targetId: "m1", metadata: { amount: 50, reason: "Merci Uwu" } });
});

test("un serveur que le bot a quitté ne fait rien", async () => {
  const { posted, run, found, event } = world();

  await run(found, { action: "send_message", channelId: "c1", text: "x" }, { ...event, guildId: "ailleurs" });

  expect(posted).toEqual([]);
});

function contextWith(...flows: Array<ReturnType<typeof graph>>) {
  const store = new MemoryAutomationStore();
  const fired: EventContext[] = [];
  const service = new AutomationService(store, async (_found, _effect, event) => void fired.push(event));

  flows.forEach((flow, index) =>
    store.automations.push({ ...automation(`a${index}`, "g1", flow), enabled: true, nextRunAt: null, scheduleMinutes: null }),
  );

  return { context: { automationService: service } as unknown as HandlerContext, fired, service };
}

const log = { id: "x", type: "action", next: null, action: "log", text: "vu" } as const;

test("fireMemberJoin : l'ancienneté du compte et le nombre de membres vont aux conditions", async () => {
  const { context, fired } = contextWith(graph({ kind: "member_join" }, [log]));
  const member = {
    id: "m1",
    guild: { id: "g1", memberCount: 10 },
    user: { createdTimestamp: Date.now() - 3.5 * 86_400_000 },
  } as unknown as GuildMember;

  await fireMemberJoin(context, member);

  expect(fired[0]).toMatchObject({ kind: "member_join", memberId: "m1", fields: { account_age_days: 3, member_count: 10 } });
});

const message = (content: string): Message<true> =>
  ({
    guildId: "g1",
    channelId: "c9",
    content,
    author: { id: "m1" },
    mentions: { users: { size: 2 } },
    attachments: { size: 1 },
    member: { roles: { cache: new Map([["r1", {}]]) } },
  }) as unknown as Message<true>;

test("fireKeyword : les champs du message sont des nombres et des identifiants, jamais le texte", async () => {
  const { context, fired } = contextWith(graph({ kind: "message_keyword", keywords: ["faq"], match: "contains", channelId: null }, [log]));

  await fireKeyword(context, message("Une question secrète sur la FAQ"));

  expect(fired[0]).toMatchObject({
    kind: "message_keyword",
    channelId: "c9",
    fields: { channel_id: "c9", message_length: 31, mention_count: 2, attachment_count: 1, author_role_ids: ["r1"], keyword: "faq" },
  });
  expect(JSON.stringify(fired)).not.toContain("secrète");
});

test("fireKeyword : un message vide ou un serveur sans automatisation de ce type ne lit rien", async () => {
  const { context, fired } = contextWith(graph({ kind: "member_join" }, [log]));

  await fireKeyword(context, message("faq"));
  await fireKeyword(context, message(""));

  expect(fired).toEqual([]);
});

test("fireRolesAdded : un rôle donné par une automatisation porte la profondeur de la chaîne, et elle est bornée", async () => {
  const { context, fired, service } = contextWith(graph({ kind: "member_role_added", roleId: "vip" }, [log]));
  const member = {
    id: "m1",
    guild: { id: "g1" },
    user: { bot: false },
    roles: { cache: new Map([["vip", {}]]) },
  } as unknown as GuildMember;

  await fireRolesAdded(context, member, ["vip"]);
  service.origins.mark("g1", "m1", "vip", 2, Date.now());
  await fireRolesAdded(context, member, ["vip"]);
  service.origins.mark("g1", "m1", "vip", 4, Date.now());
  await fireRolesAdded(context, member, ["vip"]);

  expect(fired.map((event) => event.depth)).toEqual([0, 2]);
  expect(fired[0]).toMatchObject({ kind: "member_role_added", fields: { role_id: "vip", member_role_ids: ["vip"] } });
});

test("fireRolesAdded : un bot ne déclenche rien", async () => {
  const { context, fired } = contextWith(graph({ kind: "member_role_added", roleId: "vip" }, [log]));

  await fireRolesAdded(
    context,
    { id: "b", guild: { id: "g1" }, user: { bot: true }, roles: { cache: new Map() } } as unknown as GuildMember,
    ["vip"],
  );

  expect(fired).toEqual([]);
});

test("add_role : un rôle devenu sensible depuis le réglage n'est pas donné", async () => {
  const { roleCalls, run, found, event } = world();

  await run(found, { action: "add_role", roleId: "admin" }, event);

  expect(roleCalls).toEqual([]);
});
