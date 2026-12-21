import { expect, test } from "bun:test";

import { countersWith, type Counters } from "@/domain/activity/counters.ts";
import {
  behaviorOf,
  communityOf,
  hourConcentration,
  percentile,
  type Community,
  type MemberSignals,
} from "@/domain/phaethon/behavior-profile.ts";

const NOW = new Date("2026-12-20T12:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const flat = (value = 0) => Array.from({ length: 24 }, () => value);
const atHours = (hours: number[], each: number) => flat().map((_, hour) => (hours.includes(hour) ? each : 0));

const signals = (over: Partial<Omit<MemberSignals, "totals">> & { totals?: Partial<Counters> } = {}): MemberSignals => ({
  profile: { guildId: "g", memberId: "1", firstSeenAt: ago(200), joinedAt: ago(200), leftAt: null, lastActiveAt: ago(0.5), avatar: "a" },
  identityChanges: 0,
  hours: flat(5),
  activeDays: 20,
  contacts: 5,
  sent: 40,
  received: 40,
  windowDays: 30,
  now: NOW,
  ...over,
  totals: countersWith(over.totals ?? {}),
});

const community: Community = communityOf(
  Array.from({ length: 100 }, (_, i) => ({ messages: i * 5, voiceSeconds: i * 600, contacts: Math.floor(i / 6), reactions: i })),
);

test("percentile : rang parmi les actifs, 0 pour qui n'a rien fait", () => {
  expect(percentile([1, 2, 3, 4], 0)).toBe(0);
  expect(percentile([1, 2, 3, 4], 4)).toBeCloseTo(0.875);
  expect(percentile([5, 5, 5, 5], 5)).toBeCloseTo(0.5);
  expect(percentile([], 3)).toBe(0);
});

test("hourConcentration : 0 pour une activité répartie, proche de 1 pour une seule heure", () => {
  expect(hourConcentration(flat(3))).toBeCloseTo(0, 5);
  expect(hourConcentration(atHours([14], 90))).toBeCloseTo(1, 5);
  expect(hourConcentration(flat())).toBe(0);
});

test("un membre régulier, bavard et sociable devient pilier, bavard ou sociable, avec une confiance élevée", () => {
  const result = behaviorOf(
    signals({ totals: { messages: 500, characters: 40_000, replies: 80, reactionsGiven: 60 }, activeDays: 28, contacts: 14 }),
    community,
  );

  expect(["pillar", "talker", "social"]).toContain(result.primary);
  expect(result.confidence).toBeGreaterThanOrEqual(60);
  expect(result.traits.regularity).toBeGreaterThan(0.6);
});

test("des heures de nuit dominantes donnent un oiseau de nuit", () => {
  const result = behaviorOf(
    signals({
      hours: atHours([23, 0, 1, 2, 3], 40),
      totals: { messages: 200, characters: 6_000 },
      activeDays: 12,
      contacts: 2,
      sent: 5,
      received: 5,
    }),
    community,
  );

  expect(result.primary).toBe("night-owl");
  expect(result.traits.night).toBeGreaterThan(0.9);
});

test("surtout du vocal donne un profil vocal", () => {
  const result = behaviorOf(signals({ totals: { messages: 12, voiceSeconds: 14 * 3_600 }, activeDays: 14, hours: flat(1) }), community);

  expect(result.primary).toBe("voice");
});

test("beaucoup de réactions pour peu de messages donne un réacteur", () => {
  const result = behaviorOf(
    signals({ totals: { messages: 20, reactionsGiven: 220, characters: 400 }, activeDays: 15, contacts: 2 }),
    community,
  );

  expect(result.primary).toBe("reactor");
});

test("une rafale en quelques jours donne un sprinteur", () => {
  const result = behaviorOf(
    signals({ totals: { messages: 420, characters: 8_000 }, activeDays: 3, contacts: 1, sent: 4, received: 2 }),
    community,
  );

  expect(result.primary).toBe("sprinter");
});

test("nouveau, fantôme et caméléon priment, et gardent le meilleur archétype en second", () => {
  const fresh = behaviorOf(
    signals({
      profile: { ...signals().profile, joinedAt: ago(2), firstSeenAt: ago(2) },
      totals: { messages: 120, characters: 6_000 },
      activeDays: 2,
    }),
    community,
  );
  const ghost = behaviorOf(
    signals({ profile: { ...signals().profile, lastActiveAt: ago(50) }, totals: { messages: 40 }, activeDays: 4 }),
    community,
  );
  const chameleon = behaviorOf(signals({ identityChanges: 6, totals: { messages: 300 }, activeDays: 20 }), community);

  expect(fresh.primary).toBe("newcomer");
  expect(ghost.primary).toBe("ghost");
  expect(chameleon.primary).toBe("chameleon");
  expect(chameleon.secondary).not.toBeNull();
  expect(chameleon.traits.stability).toBe(0);
});

test("peu de données = confiance faible ; plus de données = confiance plus haute", () => {
  const little = behaviorOf(signals({ totals: { messages: 3 }, activeDays: 1 }), community);
  const lots = behaviorOf(signals({ totals: { messages: 600, characters: 50_000, replies: 90 }, activeDays: 27, contacts: 14 }), community);

  expect(little.confidence).toBeLessThan(lots.confidence);
  expect(little.confidence).toBeLessThan(50);
});

test("sur un petit serveur la référence absolue remplace le rang (pas de profil faussé par 3 membres)", () => {
  const tiny = communityOf([
    { messages: 5, voiceSeconds: 0, contacts: 1, reactions: 0 },
    { messages: 6, voiceSeconds: 0, contacts: 1, reactions: 0 },
  ]);
  const result = behaviorOf(signals({ totals: { messages: 7 }, activeDays: 3, contacts: 1 }), tiny);

  // Rang 1 parmi 2 sur 7 messages ne fait pas un « membre très actif ».
  expect(result.traits.activity).toBeLessThan(0.5);
});

test("traits et confiance restent dans leurs bornes, quelles que soient les données", () => {
  const extreme = behaviorOf(
    signals({
      totals: { messages: 1e6, characters: 1e9, attachments: 1e6, reactionsGiven: 1e6, voiceSeconds: 1e8 },
      activeDays: 30,
      contacts: 500,
      hours: atHours([3], 1e6),
    }),
    community,
  );

  for (const value of Object.values(extreme.traits)) {
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  }

  expect(extreme.confidence).toBeLessThanOrEqual(100);
});
