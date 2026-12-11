import { expect, test } from "bun:test";

import {
  HANGMAN_MAX_MISTAKES,
  HANGMAN_WORDS,
  Hangman,
  makeMathChallenge,
  normalizeLetters,
  parseAnswer,
} from "@/domain/community/challenges.ts";
import { EventBoard, buildEvent } from "@/domain/community/event-board.ts";
import { DEFAULT_EVENT_SETTINGS, EVENT_KINDS, EVENT_LIFETIME_MS, rewardsOf } from "@/domain/community/random-events.ts";
import { levelOf, progressOf, xpForLevel } from "@/domain/community/xp.ts";

/** Un tirage qui rejoue des valeurs données, puis recommence. */
const sequence = (...values: number[]) => {
  let index = 0;

  return () => values[index++ % values.length]!;
};

test("les calculs ont toujours une réponse entière et la question qui va avec", () => {
  for (let seed = 0; seed < 400; seed += 1) {
    const { question, answer } = makeMathChallenge(
      sequence(((seed * 37) % 100) / 100, ((seed * 91) % 100) / 100, ((seed * 13) % 100) / 100),
    );
    const [a, op, b, op2, c] = question.split(" ");
    const x = Number(a);
    const y = Number(b);
    const expected = op === "+" && op2 ? x + y * Number(c) : op === "+" ? x + y : op === "−" ? x - y : x * y;

    expect(Number.isInteger(answer)).toBe(true);
    expect(answer).toBe(expected);
    expect(answer).toBeGreaterThan(0);
  }
});

test("une réponse au calcul est un entier seul : le bavardage n'en est jamais une", () => {
  expect(parseAnswer("42")).toBe(42);
  expect(parseAnswer("  -7 ")).toBe(-7);
  expect(parseAnswer("42 je crois")).toBeNull();
  expect(parseAnswer("4.2")).toBeNull();
  expect(parseAnswer("")).toBeNull();
  expect(parseAnswer("1234567890123")).toBeNull();
});

test("les mots du pendu se tapent tels quels : minuscules, sans accent, sans doublon", () => {
  expect(new Set(HANGMAN_WORDS).size).toBe(HANGMAN_WORDS.length);

  for (const word of HANGMAN_WORDS) {
    expect(word).toMatch(/^[a-z]{4,12}$/);
  }

  expect(normalizeLetters("Épée")).toBe("epee");
});

test("pendu : les lettres trouvées s'affichent, une lettre déjà proposée ne coûte rien, le dernier mot trouvé gagne", () => {
  const game = new Hangman("chat");

  expect(game.masked()).toBe("_ _ _ _");
  expect(game.guess("a")).toEqual({ kind: "hit" });
  expect(game.masked()).toBe("_ _ a _");
  expect(game.guess("A")).toEqual({ kind: "repeat" });
  expect(game.guess("z")).toEqual({ kind: "miss" });
  expect(game.mistakes).toBe(1);
  expect(game.guess("c")).toEqual({ kind: "hit" });
  expect(game.guess("h")).toEqual({ kind: "hit" });
  expect(game.guess("t")).toEqual({ kind: "won" });
  expect(game.masked()).toBe("c h a t");
  // Une fois fini, plus rien ne compte.
  expect(game.guess("x")).toEqual({ kind: "ignored" });
});

test("pendu : le mot entier gagne d'un coup, un mauvais mot coûte une erreur, le bavardage est ignoré", () => {
  const game = new Hangman("Éléphant");

  expect(game.guess("bonjour tout le monde")).toEqual({ kind: "ignored" });
  expect(game.guess("42")).toEqual({ kind: "ignored" });
  expect(game.guess("ab")).toEqual({ kind: "ignored" });
  expect(game.mistakes).toBe(0);
  expect(game.guess("dinosaur")).toEqual({ kind: "miss" });
  expect(game.mistakes).toBe(1);
  expect(game.guess("elephant")).toEqual({ kind: "won" });
});

test("pendu : six erreurs et c'est perdu", () => {
  const game = new Hangman("chat");
  const wrong = ["z", "x", "w", "v", "u", "q"];

  for (const letter of wrong.slice(0, HANGMAN_MAX_MISTAKES - 1)) {
    expect(game.guess(letter)).toEqual({ kind: "miss" });
  }

  expect(game.guess(wrong[HANGMAN_MAX_MISTAKES - 1]!)).toEqual({ kind: "lost" });
  expect(game.guess("c")).toEqual({ kind: "ignored" });
});

test("niveaux : 100 × niveau² d'XP, sans erreur d'arrondi aux seuils", () => {
  expect(levelOf(0)).toBe(0);
  expect(levelOf(99)).toBe(0);
  expect(levelOf(100)).toBe(1);
  expect(levelOf(399)).toBe(1);
  expect(levelOf(400)).toBe(2);

  for (let level = 0; level < 200; level += 1) {
    expect(levelOf(xpForLevel(level))).toBe(level);
    expect(levelOf(xpForLevel(level + 1) - 1)).toBe(level);
  }

  expect(progressOf(250)).toEqual({ level: 1, into: 150, needed: 300 });
});

test("gains : la pluie d'argent ne donne pas d'XP, celle d'XP pas d'argent, les défis les deux", () => {
  const settings = { moneyReward: 100, xpReward: 50 };

  expect(rewardsOf("money_drop", settings)).toEqual({ money: 100, xp: 0 });
  expect(rewardsOf("xp_drop", settings)).toEqual({ money: 0, xp: 50 });
  expect(rewardsOf("math", settings)).toEqual({ money: 100, xp: 25 });
  expect(rewardsOf("hangman", settings)).toEqual({ money: 100, xp: 50 });
  expect(rewardsOf("unscramble", settings)).toEqual({ money: 100, xp: 25 });
  expect(rewardsOf("typing", settings)).toEqual({ money: 100, xp: 25 });
  expect(rewardsOf("riddle", settings)).toEqual({ money: 100, xp: 50 });
  expect(EVENT_KINDS).toHaveLength(11);
  expect(DEFAULT_EVENT_SETTINGS.enabled).toBe(false);
});

test("un événement construit : gains figés, délai propre à son genre, question ou mot selon le cas", () => {
  const rewards = { money: 100, xp: 50 };
  const math = buildEvent(
    "math",
    "g",
    "c",
    1_000,
    () => 0,
    rewards,
    () => "abc",
  );
  const hangman = buildEvent(
    "hangman",
    "g",
    "c",
    1_000,
    () => 0,
    rewards,
    () => "def",
  );
  const drop = buildEvent(
    "money_drop",
    "g",
    "c",
    1_000,
    () => 0,
    rewards,
    () => "ghi",
  );

  expect(math).toMatchObject({ id: "abc", kind: "math", expiresAt: 1_000 + EVENT_LIFETIME_MS.math, money: 100, xp: 50 });
  expect(math.question).toBe("12 + 12");
  expect(math.answer).toBe(24);
  expect(hangman.hangman?.word).toBe(HANGMAN_WORDS[0]);
  expect(hangman.expiresAt).toBe(1_000 + EVENT_LIFETIME_MS.hangman);
  expect(drop).toMatchObject({ answer: null, question: null, hangman: null });
});

test("le tableau : premier passage amorcé sans lancer, événement dû après le délai, un seul à la fois par serveur", () => {
  let clock = 30 * 60_000;
  const board = new EventBoard(
    () => 0,
    () => clock,
  );
  const settings = { intervalMinutes: 60 };
  const minute = 60_000;

  // Premier passage : amorcé à 50 % du délai, rien ne part tout de suite.
  expect(board.due("g", settings, 0)).toBe(false);
  expect(board.due("g", settings, 29 * minute)).toBe(false);
  expect(board.due("g", settings, 30 * minute)).toBe(true);

  const event = buildEvent("money_drop", "g", "c", 30 * minute, () => 0, { money: 1, xp: 0 });
  board.open({ ...event, messageId: "m" }, settings);

  // Un autre serveur n'est pas concerné, et celui-ci n'en lance pas un second.
  expect(board.current("g")?.messageId).toBe("m");
  expect(board.due("g", settings, 500 * minute)).toBe(false);
  expect(board.due("autre", settings, 0)).toBe(false);

  clock = 31 * minute;

  // Clore est atomique : un seul appel gagne.
  expect(board.close("g", "mauvais-id")).toBe(false);
  expect(board.close("g", event.id)).toBe(true);
  expect(board.close("g", event.id)).toBe(false);
  expect(board.current("g")).toBeNull();

  // Le suivant vient 75 % du délai après le début du précédent (tirage à 0).
  expect(board.due("g", settings, 30 * minute + 44 * minute)).toBe(false);
  expect(board.due("g", settings, 30 * minute + 45 * minute)).toBe(true);
});

test("le tableau : les événements expirés sont clos et rendus, les autres restent", () => {
  let clock = 0;
  const board = new EventBoard(
    () => 0,
    () => clock,
  );
  const settings = { intervalMinutes: 60 };
  const old = buildEvent("math", "g1", "c", 0, () => 0, { money: 1, xp: 0 });
  const fresh = buildEvent("math", "g2", "c", 100_000, () => 0, { money: 1, xp: 0 });

  board.open(old, settings);
  board.open(fresh, settings);

  clock = old.expiresAt - 1;
  expect(board.expire(clock)).toEqual([]);
  expect(board.current("g1")).not.toBeNull();
  clock = old.expiresAt;
  // Un événement dont le délai est passé n'est déjà plus en cours, même avant d'être clos.
  expect(board.current("g1")).toBeNull();
  expect(board.expire(clock).map((event) => event.guildId)).toEqual(["g1"]);
  expect(board.current("g1")).toBeNull();
  expect(board.current("g2")).not.toBeNull();

  // Repousser n'ouvre rien mais empêche de relancer tout de suite.
  board.postpone("g3", 0, settings);
  expect(board.due("g3", settings, 44 * 60_000)).toBe(false);
  expect(board.due("g3", settings, 45 * 60_000)).toBe(true);
});
