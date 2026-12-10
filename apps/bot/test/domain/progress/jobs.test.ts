import { expect, test } from "bun:test";

import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { MemoryProgressStore } from "@/database/in-memory/memory-progress-store.ts";
import { messages } from "@/discord/messages.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { JOBS, JOB_LEVELS, jobCatalogEntries, jobReward, jobTarget } from "@/domain/progress/jobs.ts";
import { ProgressService, type ProgressNotice, type RewardPayer } from "@/domain/progress/progress-service.ts";
import { DEFAULT_PROGRESS_SETTINGS } from "@/domain/progress/progress-types.ts";

const GUILD = "g";

test("chaque métier a ses textes français, 20 niveaux croissants et des récompenses croissantes", () => {
  expect(Object.keys(messages.progress.jobTexts).sort()).toEqual(JOBS.map((job) => job.id).sort());

  for (const job of JOBS) {
    const targets = Array.from({ length: JOB_LEVELS }, (_, level) => jobTarget(job, level + 1));

    expect(targets).toHaveLength(20);
    expect(targets.every((target, index) => index === 0 || target > targets[index - 1]!)).toBe(true);
    expect(messages.progress.jobs.units[job.metric], `unité de ${job.metric}`).toBeString();
  }

  expect(jobReward(20).coins).toBeGreaterThan(jobReward(1).coins);
  expect(jobReward(20).xp).toBeGreaterThan(jobReward(1).xp);
  expect(jobCatalogEntries()).toHaveLength(JOBS.length);
});

test("les longs défis : le dernier niveau d'un métier de vocal demande des dizaines d'heures", () => {
  const speaker = JOBS.find((job) => job.id === "speaker")!;

  expect(jobTarget(speaker, 1)).toBe(30);
  expect(jobTarget(speaker, 20)).toBeGreaterThan(60 * 50);
});

function setup() {
  const clock = { now: Date.UTC(2026, 11, 9, 10) };
  const economy = new EconomyService(new MemoryEconomyStore(), () => new Date(clock.now));
  const store = new MemoryProgressStore();
  const payer: RewardPayer = {
    reserve: async (guildId) => (await economy.pools(guildId)).reserve,
    pay: (guildId, memberId, amount, key, reason) => economy.payReward(guildId, memberId, amount, key, reason),
    mint: async () => 0,
  };
  const service = new ProgressService(store, payer, () => new Date(clock.now));
  const notices: ProgressNotice[] = [];

  service.onNotice((notice) => notices.push(notice));
  store.configured.set(GUILD, { ...DEFAULT_PROGRESS_SETTINGS, enabled: true });
  store.featureSettings.set(GUILD, { jobsEnabled: true, jobSwitchHours: 72 });

  return { clock, store, service, notices, economy };
}

test("métiers fermés : on ne peut pas en choisir, rien n'avance", async () => {
  const { service, store, notices } = setup();

  store.featureSettings.set(GUILD, { jobsEnabled: false });

  expect(await service.chooseJob(GUILD, "a", "labourer")).toEqual({ ok: false, reason: "disabled" });
  service.note(GUILD, "a", "work", 100);
  await service.flush();
  expect(notices.filter((notice) => notice.kind === "job")).toEqual([]);
});

test("le premier choix est libre, on ne change qu'après le délai, et la progression de chaque métier est gardée", async () => {
  const { service, clock } = setup();

  expect(await service.chooseJob(GUILD, "a", "inconnu")).toEqual({ ok: false, reason: "unknown" });
  expect(await service.chooseJob(GUILD, "a", "labourer")).toEqual({ ok: true, jobId: "labourer" });
  expect(await service.chooseJob(GUILD, "a", "labourer")).toEqual({ ok: false, reason: "same" });
  expect(await service.chooseJob(GUILD, "a", "speaker")).toMatchObject({ ok: false, reason: "wait" });

  service.note(GUILD, "a", "work", 4);
  await service.flush();
  clock.now += 73 * 3_600_000;

  expect(await service.chooseJob(GUILD, "a", "speaker")).toEqual({ ok: true, jobId: "speaker" });

  const board = await service.jobBoard(GUILD, "a");

  expect(board.jobs.find((job) => job.def.id === "labourer")).toMatchObject({ level: 1, progress: 1, active: false });
  expect(board.jobs.find((job) => job.def.id === "speaker")).toMatchObject({ level: 0, active: true });
});

test("un gros gain monte plusieurs niveaux d'un coup, chacun payé une fois, et le surplus est gardé", async () => {
  const { service, notices, economy } = setup();
  const labourer = JOBS.find((job) => job.id === "labourer")!;
  const reserveBefore = (await economy.pools(GUILD)).reserve;

  await service.chooseJob(GUILD, "a", "labourer");
  service.note(GUILD, "a", "work", jobTarget(labourer, 1) + jobTarget(labourer, 2) + 1);
  await service.flush();

  const levels = notices.filter((notice) => notice.kind === "job");

  expect(levels.map((notice) => (notice.kind === "job" ? notice.level : 0))).toEqual([1, 2]);
  expect((await service.jobBoard(GUILD, "a")).jobs.find((job) => job.active)).toMatchObject({ level: 2, progress: 1 });
  expect((await economy.pools(GUILD)).reserve).toBeLessThan(reserveBefore);

  await service.flush();
  expect(notices.filter((notice) => notice.kind === "job")).toHaveLength(2);
});

test("le niveau 20 est le dernier : plus rien n'avance ensuite", async () => {
  const { service, notices } = setup();
  const labourer = JOBS.find((job) => job.id === "labourer")!;
  const total = Array.from({ length: JOB_LEVELS }, (_, level) => jobTarget(labourer, level + 1)).reduce((sum, target) => sum + target, 0);

  await service.chooseJob(GUILD, "a", "labourer");
  service.note(GUILD, "a", "work", total + 50);
  await service.flush();
  service.note(GUILD, "a", "work", 500);
  await service.flush();

  expect(notices.filter((notice) => notice.kind === "job")).toHaveLength(JOB_LEVELS);
  expect((await service.jobBoard(GUILD, "a")).jobs.find((job) => job.active)).toMatchObject({ level: 20, target: null });
});

test("le niveau d'un métier ne dépend pas de l'XP du serveur", async () => {
  const { service, store } = setup();

  await service.chooseJob(GUILD, "a", "labourer");
  await service.grantXp(GUILD, "a", 5000, "event");

  expect((await service.jobBoard(GUILD, "a")).jobs.find((job) => job.active)?.level).toBe(0);
  expect(store.xp.get(`${GUILD}:a`)).toBeGreaterThan(0);
});
