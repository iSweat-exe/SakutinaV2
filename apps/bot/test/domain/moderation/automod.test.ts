import { describe, expect, test } from "bun:test";

import { DEFAULT_AUTOMOD } from "@/domain/guilds/guild-types.ts";
import {
  BURST_MESSAGES,
  SpamWindow,
  chooseViolation,
  cleanText,
  evaluateAutomod as evaluate,
  inviteCodes,
  matchesBannedWord,
  type MessageFacts,
} from "@/domain/moderation/automod.ts";

const evaluateAutomod = (...args: Parameters<typeof evaluate>) => chooseViolation(evaluate(...args));
const MENTION_LIMIT = DEFAULT_AUTOMOD.rules.mentions.threshold;
const on = { ...DEFAULT_AUTOMOD, spam: true, links: true, words: true, mentions: true, bannedWords: ["arnaque", "c++"] };
const facts = (over: Partial<MessageFacts> = {}): MessageFacts => ({
  guildId: "g",
  memberId: "m",
  text: "bonjour",
  mentionedUsers: 0,
  roleIds: [],
  channelIds: ["c"],
  foreignInvite: false,
  at: 1_000_000,
  ...over,
});

describe("filtre de mentions", () => {
  test("plus de 5 personnes d'un coup : suppression et mute", () => {
    expect(evaluateAutomod(facts({ mentionedUsers: MENTION_LIMIT }), on, new SpamWindow())).toBeNull();
    expect(evaluateAutomod(facts({ mentionedUsers: MENTION_LIMIT + 1 }), on, new SpamWindow())).toEqual({
      rule: "mentions",
      action: "ladder",
    });
  });
});

describe("filtre de spam", () => {
  test("une rafale de messages dans la fenêtre déclenche, des messages espacés non", () => {
    const window = new SpamWindow();
    const results = Array.from({ length: BURST_MESSAGES }, (_, i) =>
      evaluateAutomod(facts({ text: `message ${i}`, at: 1_000 + i * 500 }), on, window),
    );

    expect(results.slice(0, -1).every((result) => result === null)).toBe(true);
    expect(results.at(-1)).toEqual({ rule: "spam", action: "ladder" });

    const slow = new SpamWindow();
    for (let i = 0; i < 10; i++) {
      expect(evaluateAutomod(facts({ text: `message ${i}`, at: i * 20_000 }), on, slow)).toBeNull();
    }
  });

  test("le même message trois fois en 30 secondes déclenche, quelle que soit la casse ou les espaces", () => {
    const window = new SpamWindow();

    expect(evaluateAutomod(facts({ text: "Achetez  ICI", at: 0 }), on, window)).toBeNull();
    expect(evaluateAutomod(facts({ text: "achetez ici", at: 5_000 }), on, window)).toBeNull();
    expect(evaluateAutomod(facts({ text: " ACHETEZ ici ", at: 10_000 }), on, window)?.rule).toBe("spam");
  });

  test("chaque membre a sa propre fenêtre, et on peut l'oublier ou la balayer", () => {
    const window = new SpamWindow();

    for (let i = 0; i < BURST_MESSAGES - 1; i++) {
      window.observe("g", "a", `x${i}`, i);
    }

    expect(window.observe("g", "b", "autre", 10)).toBe(false);
    window.forget("g", "a");
    expect(window.observe("g", "a", "y", 11)).toBe(false);
    window.sweep(1_000_000);
    expect(window.size).toBe(0);
  });

  test("règle éteinte : rien n'est mesuré", () => {
    const window = new SpamWindow();

    for (let i = 0; i < 20; i++) {
      expect(evaluateAutomod(facts({ text: "pareil", at: i }), { ...on, spam: false }, window)).toBeNull();
    }

    expect(window.size).toBe(0);
  });
});

describe("filtre de liens", () => {
  test("tout lien posté, quel que soit le membre ; un message sans lien et la règle éteinte passent", () => {
    for (const link of ["regarde https://exemple.com/promo", "rejoins discord.gg/abc123", "www.exemple.fr", "dsc.gg/truc", ".gg/abc123"]) {
      expect(evaluateAutomod(facts({ text: link }), on, new SpamWindow())).toEqual({ rule: "links", action: "delete" });
    }

    expect(evaluateAutomod(facts({ text: "pas de lien ici, ea.gg/x" }), on, new SpamWindow())).toBeNull();
    expect(evaluateAutomod(facts({ text: "https://x.fr" }), { ...on, links: false }, new SpamWindow())).toBeNull();
  });
});

describe("filtre de mots interdits", () => {
  test("mots entiers, sans tenir compte de la casse", () => {
    expect(matchesBannedWord("Quelle ARNAQUE !", ["arnaque"])).toBe(true);
    expect(matchesBannedWord("arnaques en série", ["arnaque"])).toBe(false);
    expect(matchesBannedWord("pré-arnaque", ["arnaque"])).toBe(true);
    expect(matchesBannedWord("j'aime le c++ !", ["c++"])).toBe(true);
    expect(matchesBannedWord("rien", [])).toBe(false);
    expect(matchesBannedWord("rien", ["  "])).toBe(false);
  });

  test("supprime sans mute, seulement si la règle est active", () => {
    expect(evaluateAutomod(facts({ text: "une arnaque" }), on, new SpamWindow())).toEqual({ rule: "words", action: "delete" });
    expect(evaluateAutomod(facts({ text: "une arnaque" }), { ...on, words: false }, new SpamWindow())).toBeNull();
  });

  test("un caractère spécial dans la liste n'est jamais interprété comme une expression régulière", () => {
    expect(matchesBannedWord("a.b", [".*"])).toBe(false);
    expect(matchesBannedWord("(x", ["(x"])).toBe(true);
  });
});

test("toutes les règles éteintes : jamais de violation", () => {
  expect(
    evaluateAutomod(facts({ text: "https://x.fr arnaque", mentionedUsers: 50, foreignInvite: true }), DEFAULT_AUTOMOD, new SpamWindow()),
  ).toBeNull();
});

describe("majuscules et invitations", () => {
  const on = { ...DEFAULT_AUTOMOD, caps: true, invites: true };

  test("crier est repéré, une phrase normale ou courte non", () => {
    expect(evaluateAutomod(facts({ text: "ARRÊTEZ TOUT DE SUITE" }), on, new SpamWindow())?.rule).toBe("caps");
    expect(evaluateAutomod(facts({ text: "Salut tout le monde" }), on, new SpamWindow())).toBeNull();
    expect(evaluateAutomod(facts({ text: "OK GG" }), on, new SpamWindow())).toBeNull();
  });

  test("le seuil des majuscules se règle, 100 % voulant dire tout en majuscules", () => {
    const at = (threshold: number) => ({ ...on, rules: { ...on.rules, caps: { ...on.rules.caps, threshold } } });
    const mixed = facts({ text: "BONJOUR À TOUS les amis" });

    expect(evaluateAutomod(mixed, at(50), new SpamWindow())?.rule).toBe("caps");
    expect(evaluateAutomod(mixed, at(90), new SpamWindow())).toBeNull();
    expect(evaluateAutomod(facts({ text: "TOUT EN MAJUSCULES" }), at(100), new SpamWindow())?.rule).toBe("caps");
  });

  test("seule une invitation vers un autre serveur compte", () => {
    expect(evaluateAutomod(facts({ text: "discord.gg/ailleurs", foreignInvite: true }), on, new SpamWindow())?.rule).toBe("invites");
    expect(evaluateAutomod(facts({ text: "discord.gg/chez-nous" }), on, new SpamWindow())).toBeNull();
  });

  test("les invitations sont lues sous toutes leurs formes", () => {
    expect(inviteCodes("discord.gg/a discord.com/invite/b discordapp.com/invite/c .gg/d discord.gg/a").codes).toEqual(["a", "b", "c", "d"]);
    expect(inviteCodes("viens sur discord.me/serveur").thirdParty).toBe(true);
    expect(inviteCodes("viens sur dsc.gg/serveur")).toEqual({ codes: [], thirdParty: true });
    expect(inviteCodes("https://ea.gg/jeu")).toEqual({ codes: [], thirdParty: false });
  });
});

test("un rôle ou un salon exempté d'une règle la saute, les autres s'appliquent ; un fil hérite de son salon", () => {
  const settings = {
    ...on,
    rules: { ...on.rules, words: { ...on.rules.words, exemptRoleIds: ["vip"], exemptChannelIds: ["parent"] } },
  };
  const text = "arnaque https://x.fr";

  expect(evaluate(facts({ text }), settings, new SpamWindow()).map((violation) => violation.rule)).toEqual(["links", "words"]);
  expect(evaluate(facts({ text, roleIds: ["vip"] }), settings, new SpamWindow()).map((violation) => violation.rule)).toEqual(["links"]);
  expect(evaluate(facts({ text, channelIds: ["fil", "parent"] }), settings, new SpamWindow()).map((violation) => violation.rule)).toEqual([
    "links",
  ]);
});

test("la règle qui suit l'échelle l'emporte sur une suppression seule", () => {
  expect(
    chooseViolation([
      { rule: "links", action: "delete" },
      { rule: "words", action: "ladder" },
    ])?.rule,
  ).toBe("words");
});

test("les caractères invisibles et les accents décomposés ne trompent pas les mots interdits", () => {
  expect(cleanText("ar\u200Bna\u00ADque")).toBe("arnaque");
  expect(matchesBannedWord("une ar\u200Dnaque", ["arnaque"])).toBe(true);
  expect(matchesBannedWord("trop pénible", ["pe\u0301nible"])).toBe(true);
});
