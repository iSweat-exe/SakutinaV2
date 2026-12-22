import { expect, test } from "bun:test";

import { MemoryAntiNukeStore } from "@/database/in-memory/memory-anti-nuke-store.ts";
import { ActionWindow } from "@/domain/anti-nuke/action-window.ts";
import { isDangerous } from "@/domain/anti-nuke/anti-nuke-rules.ts";
import { AntiNukeService } from "@/domain/anti-nuke/anti-nuke-service.ts";
import { DEFAULT_ANTI_NUKE, type NukeAction, type SnapshotData, type Trigger } from "@/domain/anti-nuke/anti-nuke-types.ts";
import { planRestore, resolveId } from "@/domain/anti-nuke/restore-plan.ts";

const START = Date.parse("2026-03-01T12:00:00Z");
const action = (seconds: number, trigger: Trigger | null = "channels_deleted", weight = 1): NukeAction => ({
  kind: "channel_delete",
  targetId: `t${seconds}-${weight}`,
  memberId: null,
  name: null,
  trigger,
  weight,
  at: new Date(START + seconds * 1_000),
});

test("la limite est dépassée, pas seulement atteinte, sur 60 secondes glissantes", () => {
  const window = new ActionWindow();
  const record = (seconds: number) => window.record("g", "a", action(seconds), DEFAULT_ANTI_NUKE.limits).tripped;

  expect([0, 10, 20].map(record)).toEqual([null, null, null]);
  // The first one is now more than 60 s old: still three.
  expect(record(65)).toBeNull();
  expect(record(66)).toBe("channels_deleted");
});

test("chaque catégorie et chaque auteur sont comptés à part ; un élagage pèse son nombre", () => {
  const window = new ActionWindow();
  const limits = DEFAULT_ANTI_NUKE.limits;

  window.record("g", "a", action(1), limits);
  window.record("g", "a", action(2), limits);
  window.record("g", "a", action(3, "channels_created"), limits);
  window.record("g", "a", action(4, null), limits);
  expect(window.record("g", "a", action(5), limits).tripped).toBeNull();
  expect(window.record("g", "b", action(6), limits).tripped).toBeNull();
  expect(window.record("g", "b", action(7, "members", 40), limits).tripped).toBe("members");
});

test("la mémoire de la fenêtre est bornée", () => {
  const window = new ActionWindow(2);
  const limits = DEFAULT_ANTI_NUKE.limits;

  window.record("g1", "a", action(1), limits);
  window.record("g2", "b", action(2), limits);
  window.record("g3", "c", action(3), limits);

  expect(window.busy("g1", new Date(START + 4_000))).toBe(false);
  expect(window.busy("g3", new Date(START + 4_000))).toBe(true);
});

test("permissions dangereuses", () => {
  expect(isDangerous(1n << 3n)).toBe(true);
  expect(isDangerous(1n << 11n)).toBe(false);
});

test("les réglages par défaut ne protègent rien tant que le serveur ne l'a pas demandé", async () => {
  const service = new AntiNukeService(new MemoryAntiNukeStore(), () => new Date(START));

  expect(await service.settings("g")).toEqual(DEFAULT_ANTI_NUKE);
  expect((await service.observe({ guildId: "g", actorId: "a", ownerId: "o", botId: "b", action: action(1) })).kind).toBe("ignored");
});

const snapshot: SnapshotData = {
  server: { name: "S", iconHash: null, iconData: null, verificationLevel: 1 },
  roles: [
    { id: "g", name: "@everyone", color: 0, permissions: "0", position: 0, hoist: false, mentionable: false, managed: false },
    { id: "r1", name: "Low", color: 0, permissions: "8", position: 1, hoist: false, mentionable: false, managed: false },
    { id: "r2", name: "High", color: 0, permissions: "0", position: 2, hoist: false, mentionable: false, managed: false },
    { id: "bot", name: "Bot", color: 0, permissions: "8", position: 3, hoist: false, mentionable: false, managed: true },
  ],
  channels: [
    { id: "c1", name: "salon", type: 0, parentId: "cat", position: 1, overwrites: [{ id: "r2", allow: "1", deny: "0" }] },
    { id: "cat", name: "Catégorie", type: 4, parentId: null, position: 0, overwrites: [] },
    { id: "c2", name: "autre", type: 0, parentId: "cat", position: 2, overwrites: [{ id: "r1", allow: "1", deny: "0" }] },
  ].map((channel) => ({ ...channel, topic: null, nsfw: false, rateLimit: 0, bitrate: null, userLimit: null })),
};
const parts = { channels: true, roles: true, bans: true, server: true };

test("plan complet : tout ce qui manque, catégories d'abord, ni @everyone ni les rôles d'intégration", () => {
  const plan = planRestore(snapshot, { roles: [{ id: "g", permissions: "0" }], channels: [] }, new Map(), parts, { full: true }, "g");

  expect(plan.roles.map((role) => role.id)).toEqual(["r1", "r2"]);
  expect(plan.channels.map((channel) => channel.id)).toEqual(["cat", "c1", "c2"]);
});

test("plan d'incident : seulement ce que l'attaque a touché, et les salons survivants retrouvent catégorie et règles", () => {
  const current = {
    roles: [
      { id: "g", permissions: "0" },
      { id: "r2", permissions: "8" },
    ],
    channels: [{ id: "c2", parentId: null, overwriteIds: [] }],
  };
  const scope = { full: false, deletedChannels: new Set(["cat"]), deletedRoles: new Set(["r1"]), changedRoles: new Set(["r2"]) } as const;
  const plan = planRestore(snapshot, current, new Map(), parts, scope, "g");

  expect(plan.roles.map((role) => role.id)).toEqual(["r1"]);
  expect(plan.permissions).toEqual([{ id: "r2", permissions: "0" }]);
  expect(plan.channels.map((channel) => channel.id)).toEqual(["cat"]);
  expect(plan.reparent).toEqual([{ id: "c2", parentId: "cat" }]);
  expect(plan.overwrites).toEqual([{ id: "c2", roles: [{ roleId: "r1", allow: "1", deny: "0" }] }]);
});

test("ce qui a déjà été recréé n'est pas refait, et une partie coupée est ignorée", () => {
  const current = { roles: [{ id: "g", permissions: "0" }], channels: [{ id: "new-cat", parentId: null, overwriteIds: [] }] };
  const map = new Map([["cat", "new-cat"]]);
  const plan = planRestore(snapshot, current, map, { ...parts, roles: false }, { full: true }, "g");

  expect(plan.roles).toEqual([]);
  expect(plan.channels.map((channel) => channel.id)).toEqual(["c1", "c2"]);
  expect(
    resolveId(
      new Map([
        ["a", "b"],
        ["b", "c"],
      ]),
      "a",
    ),
  ).toBe("c");
});
