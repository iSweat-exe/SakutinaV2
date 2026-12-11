import { expect, test } from "bun:test";
import { acquisitionPercent, parseAchievementBoard, parseMyAchievements, parseProgressFeatures } from "./achievements-schema";

const item = (extra: Record<string, unknown> = {}) => ({
  id: "first_words",
  name: "First words",
  description: "Send your first message.",
  metric: "messages",
  threshold: 1,
  xp: 10,
  coins: 20,
  secret: false,
  unlocked: 2,
  ...extra,
});

test("parseAchievementBoard accepte la forme de la fonction SQL de l'administrateur", () => {
  expect(parseAchievementBoard({ members: 3, items: [item()] })).toMatchObject({
    members: 3,
    items: [{ id: "first_words", threshold: 1, unlocked: 2, progress: null, unlockedAt: null }],
  });
  expect(parseAchievementBoard({ members: 3, items: [item({ id: 5 })] })).toBeNull();
  expect(parseAchievementBoard({ members: -1, items: [] })).toBeNull();
  expect(parseAchievementBoard(null)).toBeNull();
});

test("parseMyAchievements lit l'avancement et la date, et accepte un succès secret caché", () => {
  expect(parseMyAchievements({ members: 3, items: [item({ progress: 1, unlocked_at: "2026-12-01T10:00:00Z" })] })).toMatchObject({
    items: [{ progress: 1, unlockedAt: "2026-12-01T10:00:00Z" }],
  });
  expect(
    parseMyAchievements({
      members: 3,
      items: [item({ name: "???", metric: null, threshold: null, progress: null, unlocked_at: null, secret: true })],
    }),
  ).toMatchObject({
    items: [{ name: "???", metric: null, threshold: null, progress: null }],
  });
  expect(parseMyAchievements({ members: 3, items: [item({ progress: "1" })] })).toBeNull();
});

const features = {
  announce_channel_id: null,
  quests_enabled: false,
  timezone: "Europe/Paris",
  community_mint_bp: 20,
  jobs_enabled: false,
  job_switch_hours: 72,
};

test("parseProgressFeatures valide le salon et la liste des salons", () => {
  expect(parseProgressFeatures({ ...features, text_channels: [{ id: "c", name: "annonces", category: null }] })).toEqual({
    announceChannelId: null,
    questsEnabled: false,
    timezone: "Europe/Paris",
    communityMintBp: 20,
    jobsEnabled: false,
    jobSwitchHours: 72,
    textChannels: [{ id: "c", name: "annonces", category: null }],
  });
  expect(parseProgressFeatures({ ...features, announce_channel_id: 3, text_channels: [] })).toBeNull();
  expect(parseProgressFeatures({ ...features, announce_channel_id: "c", text_channels: [{ id: 1 }] })).toBeNull();
  expect(parseProgressFeatures({ ...features, community_mint_bp: 201, text_channels: [] })).toBeNull();
  expect(parseProgressFeatures({ ...features, quests_enabled: "yes", text_channels: [] })).toBeNull();
  expect(parseProgressFeatures({ ...features, job_switch_hours: 721, text_channels: [] })).toBeNull();
  expect(parseProgressFeatures({ ...features, jobs_enabled: 1, text_channels: [] })).toBeNull();
});

test("acquisitionPercent : part des membres, une décimale, jamais au-delà de 100", () => {
  expect(acquisitionPercent(1, 3)).toBe(33.3);
  expect(acquisitionPercent(5, 3)).toBe(100);
  expect(acquisitionPercent(0, 0)).toBe(0);
});
