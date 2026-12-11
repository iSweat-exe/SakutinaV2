import { expect, test } from "bun:test";
import { SOCIAL_ACTIONS, gifProblem, parseSocial, parseSocialMembers } from "./social-schema";

const actions = SOCIAL_ACTIONS.map((action, index) => ({
  action,
  enabled: true,
  received: index,
  gifs:
    index === 0
      ? [{ id: "6f1f6f4e-6f1f-4f4e-8f1f-6f1f6f4e6f1f", url: "https://media.example.com/a.gif", created_at: "2026-12-04T10:00:00Z" }]
      : [],
}));

const social = (extra: Record<string, unknown> = {}) => ({
  generated_at: "2026-12-04T10:00:00Z",
  settings: { enabled: true, marriage_enabled: false, custom_gifs_only: true },
  totals: { interactions: 12, members: 3 },
  actions,
  ...extra,
});

test("parseSocial accepte la forme de la fonction SQL", () => {
  const parsed = parseSocial(social());

  expect(parsed?.settings).toEqual({ enabled: true, marriageEnabled: false, customGifsOnly: true });
  expect(parsed?.totals).toEqual({ interactions: 12, members: 3 });
  expect(parsed?.actions).toHaveLength(24);
  expect(parsed?.actions[0]).toEqual({
    action: "hug",
    enabled: true,
    received: 0,
    gifs: [{ id: "6f1f6f4e-6f1f-4f4e-8f1f-6f1f6f4e6f1f", url: "https://media.example.com/a.gif", createdAt: "2026-12-04T10:00:00Z" }],
  });
});

test("parseSocial refuse ce qui n'a pas la forme attendue", () => {
  expect(parseSocial(null)).toBeNull();
  expect(parseSocial({})).toBeNull();
  expect(parseSocial(social({ settings: { enabled: "yes", marriage_enabled: true, custom_gifs_only: false } }))).toBeNull();
  expect(parseSocial(social({ settings: { enabled: true, marriage_enabled: true } }))).toBeNull();
  expect(parseSocial(social({ totals: { interactions: -1, members: 0 } }))).toBeNull();
  expect(parseSocial(social({ totals: { interactions: 1.5, members: 0 } }))).toBeNull();
  expect(parseSocial(social({ actions: "x" }))).toBeNull();
  expect(parseSocial(social({ actions: actions.slice(1) }))).toBeNull();
  expect(parseSocial(social({ actions: [{ ...actions[0], action: "slap" }, ...actions.slice(1)] }))).toBeNull();
  expect(parseSocial(social({ actions: [{ ...actions[0], gifs: [{ id: 1 }] }, ...actions.slice(1)] }))).toBeNull();
  expect(parseSocial(social({ actions: [{ ...actions[0], enabled: "no" }, ...actions.slice(1)] }))).toBeNull();
});

test("parseSocialMembers accepte les membres avec ou sans nom, et refuse une action inconnue", () => {
  const hit = { member_id: "1", name: "Aiko", avatar: null, total: 3, counts: { hug: 2, pat: 1 } };

  expect(parseSocialMembers([hit, { ...hit, member_id: "2", name: null }])).toEqual([
    { memberId: "1", name: "Aiko", avatar: null, total: 3, counts: { hug: 2, pat: 1 } },
    { memberId: "2", name: null, avatar: null, total: 3, counts: { hug: 2, pat: 1 } },
  ]);
  expect(parseSocialMembers([])).toEqual([]);
  expect(parseSocialMembers("x")).toBeNull();
  expect(parseSocialMembers([{ ...hit, counts: { slap: 1 } }])).toBeNull();
  expect(parseSocialMembers([{ ...hit, counts: { hug: -1 } }])).toBeNull();
  expect(parseSocialMembers([{ ...hit, total: "3" }])).toBeNull();
  expect(parseSocialMembers([{ ...hit, name: 5 }])).toBeNull();
});

test("gifProblem applique les règles de la base : https, sans espace, 300 caractères au plus", () => {
  expect(gifProblem("https://media.example.com/a.gif")).toBeNull();
  expect(gifProblem("  https://media.example.com/a.gif  ")).toBeNull();
  expect(gifProblem("http://media.example.com/a.gif")).not.toBeNull();
  expect(gifProblem("media.example.com/a.gif")).not.toBeNull();
  expect(gifProblem("https://media example.com/a.gif")).not.toBeNull();
  expect(gifProblem("")).not.toBeNull();
  expect(gifProblem(`https://x.example/${"a".repeat(300)}`)).not.toBeNull();
  expect(gifProblem(`https://x.example/${"a".repeat(270)}`)).toBeNull();
});
