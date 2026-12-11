import { describe, expect, test } from "bun:test";

import type { Random } from "@/domain/casino/casino-rules.ts";
import { bestScore, compareScores, pokerDeck, scoreFive, type PokerCard } from "@/domain/casino/poker.ts";
import {
  BIG_BLIND,
  RAKE_CAP,
  SMALL_BLIND,
  applyAction,
  forceFold,
  nextStreet,
  optionsOf,
  potOf,
  startHand,
  type PokerHand,
} from "@/domain/casino/poker-table.ts";

/** `"As Kh"`: rank then suit letter (s, h, d, c). */
function cards(text: string): PokerCard[] {
  const ranks: Record<string, number> = { T: 10, J: 11, Q: 12, K: 13, A: 14 };

  return text.split(" ").map((token) => ({
    rank: ranks[token[0]!] ?? Number(token[0]),
    suit: ({ s: 0, h: 1, d: 2, c: 3 } as const)[token[1] as "s" | "h" | "d" | "c"],
  }));
}

/** A deck whose top cards (drawn from the end) are `top` in order, then anything else. */
function stacked(top: string): PokerCard[] {
  const wanted = cards(top);
  const rest = pokerDeck(() => 0.5).filter((card) => !wanted.some((w) => w.rank === card.rank && w.suit === card.suit));

  return [...rest, ...wanted.reverse()];
}

const seeded =
  (seed: number): Random =>
  () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;

    return seed / 2 ** 32;
  };

describe("évaluation des mains", () => {
  const score = (text: string) => scoreFive(cards(text));

  test("les catégories se classent dans l'ordre du poker", () => {
    const ladder = [
      "As Kh Qd 9c 7s",
      "As Ah Qd 9c 7s",
      "As Ah Qd Qc 7s",
      "As Ah Ad 9c 7s",
      "5s 4h 3d 2c As",
      "As Js 9s 6s 3s",
      "As Ah Ad Kc Ks",
      "As Ah Ad Ac 7s",
      "9s 8s 7s 6s 5s",
    ].map(score);

    for (let i = 1; i < ladder.length; i++) expect(compareScores(ladder[i]!, ladder[i - 1]!)).toBeGreaterThan(0);
  });

  test("la roue (A-2-3-4-5) est une quinte au 5, sous une quinte au 6", () => {
    expect(score("As 2h 3d 4c 5s")).toEqual([4, 5]);
    expect(compareScores(score("2s 3h 4d 5c 6s"), score("As 2h 3d 4c 5s"))).toBeGreaterThan(0);
  });

  test("à catégorie égale, les kickers départagent", () => {
    expect(compareScores(score("As Ah Kd 9c 7s"), score("As Ah Qd 9c 7s"))).toBeGreaterThan(0);
    expect(compareScores(score("As Ah Kd Qc Js"), score("Ad Ac Kh Qs Js"))).toBe(0);
  });

  test("la meilleure main de cinq parmi sept cartes", () => {
    expect(bestScore(cards("As Ah 2d 7c 9s Ad Ac"))).toEqual([7, 14, 9]);
    expect(bestScore(cards("2s 3h 4s 5s 9h 9d Ks"))[0]).toBe(1);
    expect(bestScore(cards("2s 3s 4s 5s 9s 9d Ks"))[0]).toBe(5);
  });

  test("un jeu mélangé a 52 cartes distinctes", () => {
    const deck = pokerDeck(seeded(7));

    expect(new Set(deck.map((card) => `${card.rank}${card.suit}`)).size).toBe(52);
  });
});

/** Plays every betting round by checking/calling until the hand is paid. */
function playOut(hand: PokerHand, decide: (hand: PokerHand, memberId: string) => "call" | "fold" | number = () => "call"): PokerHand {
  let current = hand;

  for (let guard = 0; guard < 200 && current.status !== "done"; guard++) {
    if (current.status === "between") {
      current = nextStreet(current);
      continue;
    }

    const member = current.seats[current.turn!]!.memberId;
    const choice = decide(current, member);

    current = applyAction(
      current,
      member,
      choice === "call" ? { type: "call" } : choice === "fold" ? { type: "fold" } : { type: "raise", to: choice },
    );
  }

  return current;
}

const players = (...stacks: number[]) => stacks.map((stack, index) => ({ memberId: `p${index}`, stack }));
const chips = (hand: PokerHand): number =>
  hand.seats.reduce((sum, seat) => sum + seat.stack + (hand.status === "done" ? 0 : seat.total), 0);

describe("une main de poker", () => {
  test("les blinds sont postées et le bouton agit le premier en tête-à-tête", () => {
    const hand = startHand({ players: players(500, 500), dealer: 0, deck: stacked("As Ad Kh Kd 2c 3c 4c 5c 6c") });

    expect(hand.seats.map((seat) => seat.bet)).toEqual([SMALL_BLIND, BIG_BLIND]);
    expect(hand.seats[hand.turn!]!.memberId).toBe("p0");
    expect(optionsOf(hand, "p0")).toMatchObject({ toCall: SMALL_BLIND, canRaise: true, minTo: 2 * BIG_BLIND, maxTo: 500 });
    expect(optionsOf(hand, "p1")).toBeNull();
  });

  test("à trois, la première parole est après la grosse blind, et la grosse blind a l'option", () => {
    let hand = startHand({ players: players(500, 500, 500), dealer: 0, deck: stacked("As Ad Kh Kd 2c 3c 4c 5c 6c") });

    expect(hand.seats[hand.turn!]!.memberId).toBe("p0");
    hand = applyAction(hand, "p0", { type: "call" });
    hand = applyAction(hand, "p1", { type: "call" });
    expect(hand.status).toBe("betting");
    expect(hand.seats[hand.turn!]!.memberId).toBe("p2");
    hand = applyAction(hand, "p2", { type: "call" });
    expect(hand.status).toBe("between");
  });

  test("une relance minimale, trop petite, est refusée ; un tout-en-dessous du minimum passe", () => {
    const hand = startHand({ players: players(500, 500), dealer: 0, deck: stacked("As Ad Kh Kd 2c 3c 4c 5c 6c") });

    expect(() => applyAction(hand, "p0", { type: "raise", to: 15 })).toThrow();
    expect(() => applyAction(hand, "p1", { type: "call" })).toThrow();

    const short = startHand({ players: players(14, 500), dealer: 0, deck: stacked("As Ad Kh Kd 2c 3c 4c 5c 6c") });

    expect(applyAction(short, "p0", { type: "raise", to: 14 }).seats[0]!.allIn).toBe(true);
  });

  test("tout le monde se couche : le dernier ramasse sans rake avant le flop", () => {
    const hand = playOut(
      startHand({ players: players(500, 500, 500), dealer: 0, deck: stacked("As Ad Kh Kd 2c 3c 4c 5c 6c") }),
      (_, member) => (member === "p2" ? "call" : "fold"),
    );

    expect(hand.status).toBe("done");
    expect(hand.result).toMatchObject({ showdown: false, rake: 0 });
    expect(hand.seats.map((seat) => seat.stack)).toEqual([500, 495, 505]);
    expect(chips(hand)).toBe(1_500);
  });

  test("abattage : la meilleure main gagne le pot, le rake (5 %, plafonné) est le seul prélèvement", () => {
    // Deal order: p0 gets 1st and 3rd cards, p1 the 2nd and 4th. p0 = AA, p1 = KK; the board gives nothing to either.
    const deck = stacked("As Kh Ad Kd 2c 7d 9h Jc 3s");
    const hand = playOut(startHand({ players: players(1_000, 1_000), dealer: 0, deck }), (current, member) =>
      current.street === "pre" && member === "p0" ? 300 : "call",
    );

    expect(hand.result?.showdown).toBe(true);
    expect(hand.result?.won).toEqual({ p0: 570 });
    expect(hand.result?.rake).toBe(RAKE_CAP);
    expect(hand.seats.map((seat) => seat.stack)).toEqual([1_270, 700]);
    expect(chips(hand) + 30).toBe(2_000);
  });

  test("égalité : le pot est coupé, la pièce impaire va au premier à gauche du bouton", () => {
    // Both play the board (a royal flush in spades: AKQJT).
    const deck = stacked("2c 3d 2h 4d 5h 3c As Ks Qs Js Ts");
    const hand = playOut(startHand({ players: players(500, 500, 500), dealer: 0, deck }));

    // 30 in the pot, 1 of rake: 29 splits as 9 each, the 2 odd chips going to the first seat left of the button.
    expect(hand.result).toMatchObject({ rake: 1, won: { p0: 9, p1: 11, p2: 9 } });
    expect(chips(hand)).toBe(1_500 - hand.result!.rake);
  });

  test("tout-in court : pot principal et pot annexe, la mise non suivie est rendue", () => {
    // p0 (AA) is all-in for 100, p1 (KK) calls from a deep stack and p2 (QQ, 400) also calls: p2 and p1 contest the side pot.
    const deck = stacked("As Ks Qs Ad Kd Qd 2c 3c 7d 9h Jc");
    let hand = startHand({ players: players(100, 500, 400), dealer: 2, deck });

    hand = playOut(hand, (current, member) => {
      if (member === "p0") return 100;
      if (current.street === "pre") return "call";

      return member === "p1" ? 400 : "call";
    });

    expect(hand.status).toBe("done");
    expect(hand.result!.won.p0).toBeGreaterThan(0);
    expect(chips(hand) + hand.result!.rake).toBe(1_000);
  });

  test("un joueur qui part se couche : sur sa parole comme en dehors", () => {
    let hand = startHand({ players: players(500, 500, 500), dealer: 0, deck: stacked("As Ad Kh Kd 2c 3c 4c 5c 6c") });

    hand = forceFold(hand, "p1");
    expect(hand.seats[1]!.folded).toBe(true);
    expect(hand.seats[hand.turn!]!.memberId).toBe("p0");
    hand = forceFold(hand, "p0");
    expect(hand.status).toBe("done");
    expect(hand.result?.won).toEqual({ p2: 10 });
    expect(hand.seats.map((seat) => seat.stack)).toEqual([500, 495, 505]);
  });

  test("le pot affiché inclut tout ce qui a été misé", () => {
    const hand = startHand({ players: players(500, 500), dealer: 0, deck: stacked("As Ad Kh Kd 2c 3c 4c 5c 6c") });

    expect(potOf(hand)).toBe(SMALL_BLIND + BIG_BLIND);
  });

  test("des milliers de mains au hasard : aucun jeton n'est créé ni perdu hors rake", () => {
    const random = seeded(2026);

    for (let game = 0; game < 400; game++) {
      const count = 2 + Math.floor(random() * 5);
      const stacks = Array.from({ length: count }, () => 20 + Math.floor(random() * 1_000));
      const total = stacks.reduce((sum, stack) => sum + stack, 0);
      let hand = startHand({ players: players(...stacks), dealer: Math.floor(random() * count), deck: pokerDeck(random) });

      hand = playOut(hand, (current, member) => {
        const options = optionsOf(current, member)!;
        const roll = random();

        if (roll < 0.15) return "fold";
        if (roll < 0.35 && options.canRaise) return options.minTo + Math.floor(random() * (options.maxTo - options.minTo + 1));

        return "call";
      });

      expect(hand.status).toBe("done");
      expect(hand.seats.reduce((sum, seat) => sum + seat.stack, 0) + hand.result!.rake).toBe(total);
      expect(hand.seats.every((seat) => seat.stack >= 0)).toBe(true);
    }
  });
});
