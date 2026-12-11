import { expect, test } from "bun:test";
import { parseMyQuests, parseQuests } from "./quests-schema";

const current = {
  quest_id: "c_chat",
  name: "A lively week",
  description: "x",
  metric: "messages",
  goal: 200,
  progress: 40,
  done_at: null,
  minted: 0,
  contributors: 3,
};
const quests = (extra: Record<string, unknown> = {}) => ({
  week_start: "2026-12-07",
  money_supply: 1_050_000,
  weekly_cap: 2100,
  minted_7d: 0,
  current,
  history: [],
  ...extra,
});

test("parseQuests accepte la forme de la fonction SQL", () => {
  expect(parseQuests(quests())).toMatchObject({ weeklyCap: 2100, current: { questId: "c_chat", goal: 200, contributors: 3 }, history: [] });
  expect(parseQuests(quests({ current: null }))).toMatchObject({ current: null });
  expect(
    parseQuests(
      quests({
        history: [
          {
            week_start: "2026-11-30",
            quest_id: "c_voice",
            name: "Voices carry",
            goal: 100,
            progress: 100,
            done_at: "2026-12-03T10:00:00Z",
            minted: 2100,
          },
        ],
      }),
    ),
  ).toMatchObject({
    history: [{ weekStart: "2026-11-30", minted: 2100, doneAt: "2026-12-03T10:00:00Z" }],
  });
});

test("parseQuests refuse ce qui n'a pas la forme attendue", () => {
  expect(parseQuests(null)).toBeNull();
  expect(parseQuests(quests({ weekly_cap: -1 }))).toBeNull();
  expect(parseQuests(quests({ current: { ...current, goal: "x" } }))).toBeNull();
  expect(parseQuests(quests({ history: [{ week_start: 3 }] }))).toBeNull();
});

test("parseMyQuests lit les quêtes du membre et sa part de la communauté", () => {
  const mine = {
    enabled: true,
    items: [
      {
        quest_id: "d_chat",
        period: "daily",
        name: "Chat a bit",
        description: "x",
        goal: 20,
        progress: 5,
        done_at: null,
        xp: 15,
        coins: 15,
      },
    ],
    community: { quest_id: "c_chat", name: "A lively week", description: "x", goal: 200, progress: 40, done_at: null, mine: 12 },
  };

  expect(parseMyQuests(mine)).toMatchObject({ enabled: true, items: [{ period: "daily", progress: 5 }], community: { mine: 12 } });
  expect(parseMyQuests({ ...mine, community: null })).toMatchObject({ community: null });
  expect(parseMyQuests({ ...mine, items: [{ ...mine.items[0], period: "monthly" }] })).toBeNull();
  expect(parseMyQuests({ enabled: "yes", items: [] })).toBeNull();
});
