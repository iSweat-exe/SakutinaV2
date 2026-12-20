import { expect, test } from "bun:test";

import { MemoryAutomationStore } from "@/database/in-memory/memory-automation-store.ts";
import { AutomationLimiter } from "@/domain/automation/automation-guards.ts";
import { AutomationService } from "@/domain/automation/automation-service.ts";
import type { Action, EventContext, Graph } from "@/domain/automation/automation-types.ts";
import { automation, action, graph, GUILD_A, GUILD_B, message } from "./fixtures.ts";

type Done = Readonly<{ automation: string; effect: Action; event: EventContext }>;

function setup(options: { limiter?: AutomationLimiter; failing?: boolean; present?: (guildId: string) => boolean } = {}) {
  const store = new MemoryAutomationStore();
  const done: Done[] = [];
  const clock = { now: Date.parse("2026-12-19T10:00:00Z") };
  const service = new AutomationService(
    store,
    async (found, effect, event) => {
      if (options.failing && effect.action === "send_message") throw new Error("Missing Access");
      done.push({ automation: found.id, effect, event });
    },
    undefined,
    options.limiter,
    () => clock.now,
    options.present,
  );
  const add = (id: string, guildId: string, flow: Graph, enabled = true, extra: { scheduleMinutes?: number; nextRunAt?: Date } = {}) =>
    store.automations.push({
      ...automation(id, guildId, flow),
      enabled,
      nextRunAt: extra.nextRunAt ?? null,
      scheduleMinutes: extra.scheduleMinutes ?? null,
    });

  return { store, service, done, clock, add };
}

const join = (guildId: string, patch: Partial<EventContext> = {}): EventContext => ({
  guildId,
  kind: "member_join",
  memberId: "m1",
  channelId: null,
  fields: { account_age_days: 2, member_count: 10 },
  depth: 0,
  ...patch,
});

const welcome = graph({ kind: "member_join" }, [message("a", "b", "Bienvenue"), action("b", null, { action: "add_role", roleId: "r1" })]);

test("une arrivée lance les automatisations actives du serveur, dans l'ordre du graphe", async () => {
  const { service, done, add } = setup();

  add("a1", GUILD_A, welcome);

  expect(await service.fire(join(GUILD_A))).toBe(1);
  expect(done.map((entry) => entry.effect.action)).toEqual(["send_message", "add_role"]);
  expect(done[0]?.event.memberId).toBe("m1");
});

test("un autre serveur, une automatisation coupée ou un autre déclencheur ne se lancent pas", async () => {
  const { service, done, add } = setup();

  add("a1", GUILD_A, welcome);
  add("off", GUILD_A, welcome, false);
  add("b1", GUILD_B, welcome);
  add("kw", GUILD_A, graph({ kind: "message_keyword", keywords: ["x"], match: "contains", channelId: null }, [message("a")]));

  expect(await service.fire(join(GUILD_A))).toBe(1);
  expect(done.map((entry) => entry.automation)).toEqual(["a1", "a1"]);
});

test("une condition fausse n'envoie rien mais l'automatisation compte comme lancée", async () => {
  const { service, done, add } = setup();

  add(
    "a1",
    GUILD_A,
    graph({ kind: "member_join" }, [
      { id: "if", type: "condition", expr: { op: "cmp", field: "account_age_days", cmp: "lt", value: 1 }, then: "say", else: null },
      message("say"),
    ]),
  );

  expect(await service.fire(join(GUILD_A))).toBe(1);
  expect(done).toEqual([]);
});

test("une action qui échoue n'empêche ni la suivante ni les autres automatisations", async () => {
  const { service, done, add } = setup({ failing: true });

  add("a1", GUILD_A, welcome);
  add("a2", GUILD_A, graph({ kind: "member_join" }, [action("x", null, { action: "log", text: "vu" })]));

  expect(await service.fire(join(GUILD_A))).toBe(2);
  expect(done.map((entry) => `${entry.automation}:${entry.effect.action}`)).toEqual(["a1:add_role", "a2:log"]);
});

test("le plafond par minute coupe une automatisation qui s'emballe", async () => {
  const { service, done, add } = setup({ limiter: new AutomationLimiter(2, 100) });

  add("a1", GUILD_A, graph({ kind: "member_join" }, [action("x", null, { action: "log", text: "vu" })]));

  const started = [await service.fire(join(GUILD_A)), await service.fire(join(GUILD_A)), await service.fire(join(GUILD_A))];

  expect(started).toEqual([1, 1, 0]);
  expect(done).toHaveLength(2);
});

test("une chaîne trop profonde s'arrête avant d'exécuter quoi que ce soit", async () => {
  const { service, done, add } = setup();

  add("a1", GUILD_A, welcome);

  expect(await service.fire(join(GUILD_A, { depth: 4 }))).toBe(0);
  expect(await service.fire(join(GUILD_A, { depth: 3 }))).toBe(1);
  expect(done.length).toBeGreaterThan(0);
});

const keywordFlow = graph({ kind: "message_keyword", keywords: ["règles"], match: "contains", channelId: null }, [
  action("a", "wait", { action: "send_message", channelId: "event", text: "Voir {channel}" }),
  { id: "wait", type: "delay", seconds: 120, next: "z" },
  action("z", null, { action: "log", text: "relu" }),
]);

const message$ = (content: string): [EventContext, string] => [
  {
    guildId: GUILD_A,
    kind: "message_keyword",
    memberId: "m1",
    channelId: "c9",
    fields: { channel_id: "c9", message_length: content.length, mention_count: 0, attachment_count: 0, author_role_ids: [] },
    depth: 0,
  },
  content,
];

test("un mot-clé déclenche, ajoute le mot trouvé aux champs, et le texte du message n'est jamais gardé", async () => {
  const { service, store, done, add } = setup();

  add("kw", GUILD_A, keywordFlow);

  expect(await service.fire(...message$("Quelles sont les règles ?"))).toBe(1);
  expect(await service.fire(...message$("rien à voir"))).toBe(0);
  expect(done[0]?.event.fields.keyword).toBe("règles");
  expect(JSON.stringify([...store.runs])).not.toContain("Quelles sont");
  expect(JSON.stringify(done)).not.toContain("Quelles sont");
});

test("un délai écrit l'exécution en base puis la reprend, une seule fois, quand elle est échue", async () => {
  const { service, store, done, clock, add } = setup();

  add("kw", GUILD_A, keywordFlow);
  await service.fire(...message$("les règles"));

  expect(done.map((entry) => entry.effect.action)).toEqual(["send_message"]);
  expect(store.runs).toHaveLength(1);
  expect(store.runs[0]).toMatchObject({ nodeId: "z", memberId: "m1", channelId: "c9", guildId: GUILD_A });
  expect(store.runs[0]?.runAt.getTime()).toBe(clock.now + 120_000);

  expect(await service.runDue()).toBe(0);
  clock.now += 119_000;
  expect(await service.runDue()).toBe(0);
  clock.now += 1_000;
  expect(await service.runDue()).toBe(1);
  expect(await service.runDue()).toBe(0);
  expect(done.map((entry) => entry.effect.action)).toEqual(["send_message", "log"]);
  expect(done[1]?.event).toMatchObject({ memberId: "m1", channelId: "c9", kind: "message_keyword" });
  expect(store.runs).toEqual([]);
});

test("une automatisation coupée ou supprimée pendant le délai n'agit pas à l'échéance", async () => {
  const { service, store, done, clock, add } = setup();

  add("kw", GUILD_A, keywordFlow);
  await service.fire(...message$("les règles"));
  store.automations[0]!.enabled = false;
  clock.now += 200_000;

  expect(await service.runDue()).toBe(0);
  expect(done).toHaveLength(1);
  expect(store.runs).toEqual([]);
});

test("un serveur que le bot a quitté n'est pas repris", async () => {
  const { service, done, clock, add } = setup({ present: (guildId) => guildId !== GUILD_A });

  add("kw", GUILD_A, keywordFlow);
  await service.fire(...message$("les règles"));
  clock.now += 200_000;

  expect(await service.runDue()).toBe(0);
  expect(done).toHaveLength(1);
});

test("au plus 200 exécutions en attente par serveur : la suivante est abandonnée sans casser le flux", async () => {
  const { service, store, done, add } = setup({ limiter: new AutomationLimiter(1_000, 1_000, 1_000) });

  add("kw", GUILD_A, keywordFlow);

  for (let i = 0; i < 205; i += 1) {
    await service.fire(...message$("les règles"));
  }

  expect(store.runs).toHaveLength(200);
  expect(done.filter((entry) => entry.effect.action === "send_message")).toHaveLength(205);
});

test("un rôle donné avec le bon identifiant déclenche, un autre non", async () => {
  const { service, done, add } = setup();

  add("rr", GUILD_A, graph({ kind: "member_role_added", roleId: "vip" }, [action("x", null, { action: "log", text: "vip" })]));

  const added = (roleId: string): EventContext => ({
    guildId: GUILD_A,
    kind: "member_role_added",
    memberId: "m1",
    channelId: null,
    fields: { role_id: roleId, member_role_ids: [roleId] },
    depth: 0,
  });

  expect(await service.fire(added("autre"))).toBe(0);
  expect(await service.fire(added("vip"))).toBe(1);
  expect(done).toHaveLength(1);
});

test("une automatisation planifiée se lance à l'échéance, une fois, puis attend sa prochaine date", async () => {
  const { service, store, done, clock, add } = setup();

  add("daily", GUILD_A, graph({ kind: "schedule", everyMinutes: 60 }, [action("x", null, { action: "log", text: "tick" })]), true, {
    scheduleMinutes: 60,
    nextRunAt: new Date(clock.now - 1_000),
  });
  add("later", GUILD_A, graph({ kind: "schedule", everyMinutes: 60 }, [action("y", null, { action: "log", text: "tard" })]), true, {
    scheduleMinutes: 60,
    nextRunAt: new Date(clock.now + 60_000),
  });

  expect(await service.runSchedules()).toBe(1);
  expect(await service.runSchedules()).toBe(0);
  expect(done).toHaveLength(1);
  expect(done[0]?.event).toMatchObject({ kind: "schedule", memberId: null, fields: { hour_utc: 10, weekday: 6 } });
  expect(store.automations[0]?.nextRunAt?.getTime()).toBe(clock.now + 3_600_000);

  // A long stop gives one run, not a burst of catch-up runs.
  clock.now += 10 * 3_600_000;
  expect(await service.runSchedules()).toBe(2);
  expect(await service.runSchedules()).toBe(0);
});

test("les compteurs d'exécution sont écrits d'un coup, seulement pour les nouvelles exécutions", async () => {
  const { service, store, clock, add } = setup();

  add("kw", GUILD_A, keywordFlow);
  await service.fire(...message$("les règles"));
  await service.fire(...message$("les règles"));
  clock.now += 200_000;
  await service.runDue();
  await service.flushStats();
  await service.flushStats();

  expect(store.stats.get("kw")?.runs).toBe(2);
});

test("forget efface les exécutions en attente du membre, et purge celles abandonnées depuis plus de 24 h", async () => {
  const { service, store, clock, add } = setup();

  add("kw", GUILD_A, keywordFlow);
  await service.fire(...message$("les règles"));
  await service.fire({ ...message$("les règles")[0], memberId: "m2" }, "les règles");

  await service.forget(GUILD_A, "m1");
  expect(store.runs.map((run) => run.memberId)).toEqual(["m2"]);

  expect(await service.purge(new Date(clock.now + 120_000 + 23 * 3_600_000))).toBe(0);
  expect(await service.purge(new Date(clock.now + 120_000 + 25 * 3_600_000))).toBe(1);
});

test("has : sait sans rien lire de plus si un serveur a des automatisations pour un déclencheur", async () => {
  const { service, add } = setup();

  add("kw", GUILD_A, keywordFlow);

  expect(await service.has(GUILD_A, "message_keyword")).toBe(true);
  expect(await service.has(GUILD_A, "member_join")).toBe(false);
  expect(await service.has(GUILD_B, "message_keyword")).toBe(false);
});
