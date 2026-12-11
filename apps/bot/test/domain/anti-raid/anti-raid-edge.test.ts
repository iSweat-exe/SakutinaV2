import { describe, expect, test } from "bun:test";

import { MemoryRaidStore } from "@/database/in-memory/memory-raid-store.ts";
import { DEFAULT_ANTI_RAID, RAID_CALM_MS, RAID_RETENTION_DAYS, type AntiRaidSettings } from "@/domain/anti-raid/anti-raid-rules.ts";
import { AntiRaidService } from "@/domain/anti-raid/anti-raid-service.ts";
import { JoinBurstDetector } from "@/domain/anti-raid/join-burst.ts";

const DAY = 86_400_000;
const NOW = new Date("2026-11-06T12:00:00Z");
const settings = (overrides: Partial<AntiRaidSettings> = {}): AntiRaidSettings => ({
  ...DEFAULT_ANTI_RAID,
  enabled: true,
  joinThreshold: 3,
  windowSeconds: 10,
  minAccountAgeDays: 0,
  ...overrides,
});
const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1_000);

describe("détecteur de rafales : cas limites", () => {
  test("un module éteint ne déclare jamais de raid, même au-dessus du seuil", () => {
    const detector = new JoinBurstDetector();
    const rules = settings({ enabled: false });

    for (let i = 1; i <= 10; i += 1) {
      expect(detector.record("g", `100000${i}`, at(i * 0.1), rules).kind).toBe("calm");
    }
  });

  test("un même compte qui revient n'est compté qu'une fois dans la fenêtre", () => {
    const detector = new JoinBurstDetector();
    const rules = settings({ joinThreshold: 3 });

    detector.record("g", "1000001", at(0), rules);
    detector.record("g", "1000001", at(1), rules);
    expect(detector.record("g", "1000001", at(2), rules)).toMatchObject({ kind: "calm", weighted: 1 });
  });

  test("un raid manuel ne se calme jamais seul, une rafale se calme après le délai", () => {
    const detector = new JoinBurstDetector();

    detector.begin("manual", "r1", at(0), true);
    detector.begin("burst", "r2", at(0), false, 5);

    expect(detector.sweep(at(RAID_CALM_MS / 1_000 - 1))).toEqual([]);
    expect(detector.sweep(at(RAID_CALM_MS / 1_000))).toEqual([{ guildId: "burst", raidId: "r2", joins: 5 }]);
    expect(detector.active("burst")).toBeNull();
    expect(detector.active("manual")).toMatchObject({ raidId: "r1", manual: true });
  });

  test("une arrivée pendant un raid repousse le calme", () => {
    const detector = new JoinBurstDetector();

    detector.begin("g", "r", at(0), false);
    detector.record("g", "1000001", at(100), settings());

    expect(detector.sweep(at(RAID_CALM_MS / 1_000))).toEqual([]);
    expect(detector.sweep(at(100 + RAID_CALM_MS / 1_000))).toHaveLength(1);
  });

  test("le balayage oublie les vieilles arrivées : elles ne comptent plus pour un seuil", () => {
    const detector = new JoinBurstDetector();
    const rules = settings({ joinThreshold: 2, windowSeconds: 600 });

    detector.record("g", "1000001", at(0), rules);
    detector.sweep(at(500), 120_000);

    expect(detector.record("g", "1000002", at(501), rules)).toMatchObject({ kind: "calm", weighted: 1 });
  });
});

describe("service anti-raid : cas limites", () => {
  const build = (rules = settings()) => {
    const store = new MemoryRaidStore();
    let now = NOW;

    return {
      store,
      antiRaid: new AntiRaidService(
        store,
        async () => rules,
        () => now,
      ),
      advance: (ms: number) => (now = new Date(now.getTime() + ms)),
    };
  };

  test("un raid déjà ouvert en base (autre source) sert de raid : l'arrivée en fait partie", async () => {
    const { store, antiRaid } = build();

    await store.start({
      id: "ouvert",
      guildId: "g",
      startedAt: NOW,
      trigger: "manual",
      startedBy: "a",
      joins: 0,
      windowSeconds: 30,
      action: "kick",
    });

    await antiRaid.onJoin("g", "1000001", at(0));
    await antiRaid.onJoin("g", "1000002", at(1));
    const third = await antiRaid.onJoin("g", "1000003", at(2));

    expect(third).toMatchObject({ kind: "raider", raidId: "ouvert" });
    expect((await store.find("ouvert"))?.joins).toBe(1);
    expect(antiRaid.active("g")).toMatchObject({ raidId: "ouvert", manual: true });
  });

  test("un verrouillage manuel est refusé si la base garde déjà un raid ouvert", async () => {
    const { store, antiRaid } = build();

    await store.start({
      id: "ouvert",
      guildId: "g",
      startedAt: NOW,
      trigger: "burst",
      startedBy: null,
      joins: 3,
      windowSeconds: 30,
      action: "kick",
    });

    expect(await antiRaid.startManual("g", "admin")).toBeNull();
    expect(antiRaid.active("g")).toBeNull();
  });

  test("un raid manuel survit au balayage de calme", async () => {
    const { antiRaid, advance } = build();

    await antiRaid.startManual("g", "admin");
    advance(10 * RAID_CALM_MS);

    expect(await antiRaid.endCalmed()).toEqual([]);
    expect(antiRaid.active("g")).not.toBeNull();
  });

  test("les demandes du panneau sont traitées dans l'ordre puis marquées", async () => {
    const { store, antiRaid } = build();

    await store.enqueueCommand("g", "start", "admin");
    await store.enqueueCommand("g", "end", "admin");

    const pending = await antiRaid.pendingCommands();
    expect(pending.map((command) => command.action)).toEqual(["start", "end"]);

    await antiRaid.finishCommand(pending[0]!.id, "done");
    await antiRaid.finishCommand(pending[1]!.id, "failed", "pas de permission");

    expect(await antiRaid.pendingCommands()).toEqual([]);
  });

  test("la purge supprime les raids clos depuis plus d'un an et garde les récents et les ouverts", async () => {
    const { store, antiRaid } = build();
    const base = { guildId: "g", trigger: "manual", startedBy: "a", joins: 0, windowSeconds: 30, action: "kick" } as const;

    await store.start({ ...base, id: "vieux", guildId: "a", startedAt: new Date(NOW.getTime() - 400 * DAY) });
    await store.end("vieux", new Date(NOW.getTime() - (RAID_RETENTION_DAYS + 1) * DAY), null);
    await store.start({ ...base, id: "recent", guildId: "b", startedAt: NOW });
    await store.end("recent", NOW, null);
    await store.start({ ...base, id: "ouvert", guildId: "c", startedAt: new Date(NOW.getTime() - 400 * DAY) });

    expect(await antiRaid.purgeExpired(NOW)).toBe(1);
    expect(await store.find("vieux")).toBeNull();
    expect(await store.find("recent")).not.toBeNull();
    expect(await store.find("ouvert")).not.toBeNull();
  });

  test("lever un raid inconnu ou déjà levé ne renvoie rien", async () => {
    const { antiRaid } = build();

    expect(await antiRaid.end("g", "admin")).toBeNull();
  });
});
