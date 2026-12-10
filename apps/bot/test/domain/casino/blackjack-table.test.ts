import { describe, expect, test } from "bun:test";

import type { Card } from "@/domain/casino/blackjack.ts";
import {
  TABLE_SEATS,
  TableError,
  canDoubleSeat,
  doubleDown,
  emptyTable,
  everyoneReady,
  hit,
  leave,
  nextRound,
  placeBet,
  playDealer,
  settle,
  sit,
  stand,
  startRound,
  startRoundWithDeck,
  type Table,
} from "@/domain/casino/blackjack-table.ts";

const c = (rank: Card["rank"]): Card => ({ rank, suit: "♠" });

/** Un jeu truqué : deux joueurs puis le croupier reçoivent leurs cartes dans l'ordre de la donne, puis la suite. */
const stacked = (...ranks: Card["rank"][]): Card[] => [...ranks.map(c), ...Array.from({ length: 20 }, () => c("2"))];

function seated(...ids: string[]): Table {
  return ids.reduce((table, id) => placeBet(sit(table, id), id, 100), emptyTable());
}

const codeOf = (action: () => unknown): string | undefined => {
  try {
    action();
  } catch (error) {
    return error instanceof TableError ? error.code : "other";
  }

  return undefined;
};

describe("assise et mises", () => {
  test("on s'assoit une fois, jusqu'à la limite de places", () => {
    let table = emptyTable();

    for (let i = 0; i < TABLE_SEATS; i++) {
      table = sit(table, `m${i}`);
    }

    expect(codeOf(() => sit(table, "m0"))).toBe("seated");
    expect(codeOf(() => sit(table, "extra"))).toBe("full");
  });

  test("se lever libère la place ; un inconnu ne peut ni se lever ni miser", () => {
    const table = sit(emptyTable(), "a");

    expect(leave(table, "a").seats).toHaveLength(0);
    expect(codeOf(() => leave(table, "b"))).toBe("not_seated");
    expect(codeOf(() => placeBet(table, "b", 100))).toBe("not_seated");
  });

  test("une mise invalide est refusée", () => {
    const table = sit(emptyTable(), "a");

    expect(codeOf(() => placeBet(table, "a", 0))).toBe("bad_bet");
    expect(codeOf(() => placeBet(table, "a", 1.5))).toBe("bad_bet");
  });

  test("la manche ne démarre pas sans mise", () => {
    expect(codeOf(() => startRound(sit(emptyTable(), "a"), () => 0.5))).toBe("no_bets");
  });

  test("everyoneReady exige que tous les assis aient misé", () => {
    const withBet = placeBet(sit(emptyTable(), "a"), "a", 50);

    expect(everyoneReady(withBet)).toBe(true);
    expect(everyoneReady(sit(withBet, "b"))).toBe(false);
    expect(everyoneReady(emptyTable())).toBe(false);
  });
});

describe("la donne", () => {
  test("deux cartes par joueur puis deux au croupier, dans l'ordre", () => {
    // a: 10 + 8, b: 9 + 7, croupier: K + 6.
    const table = startRoundWithDeck(seated("a", "b"), stacked("10", "9", "8", "7", "K", "6"));

    expect(table.seats[0]!.hand.map((card) => card.rank)).toEqual(["10", "8"]);
    expect(table.seats[1]!.hand.map((card) => card.rank)).toEqual(["9", "7"]);
    expect(table.dealer.map((card) => card.rank)).toEqual(["K", "6"]);
    expect(table.phase).toBe("playing");
    expect(table.turn).toBe(0);
  });

  test("un siège sans mise regarde et n'est pas servi", () => {
    const table = startRoundWithDeck(placeBet(sit(seated("a"), "spectator"), "a", 100), stacked("10", "8", "K", "6"));

    expect(table.seats[1]!.hand).toHaveLength(0);
    expect(table.seats[1]!.status).toBe("betting");
  });

  test("un blackjack du joueur est décidé d'emblée et le tour passe au suivant", () => {
    const table = startRoundWithDeck(seated("a", "b"), stacked("A", "9", "K", "7", "10", "6"));

    expect(table.seats[0]!.status).toBe("blackjack");
    expect(table.turn).toBe(1);
  });

  test("un blackjack du croupier ferme la manche aussitôt", () => {
    const table = startRoundWithDeck(seated("a", "b"), stacked("10", "9", "8", "7", "A", "K"));

    expect(table.phase).toBe("finished");
    expect(table.turn).toBeNull();
    expect(settle(playDealer(table)).map((result) => result.outcome)).toEqual(["lose", "lose"]);
  });

  test("blackjack croupier contre blackjack joueur : égalité", () => {
    const table = startRoundWithDeck(seated("a", "b"), stacked("A", "9", "K", "7", "A", "K"));

    expect(settle(table).map((result) => result.outcome)).toEqual(["push", "lose"]);
  });

  test("tout le monde en blackjack : la manche est finie sans tour de jeu", () => {
    const table = startRoundWithDeck(seated("a"), stacked("A", "K", "9", "7"));

    expect(table.phase).toBe("finished");
    expect(settle(playDealer(table))[0]).toMatchObject({ outcome: "blackjack", payout: 250, net: 150 });
  });
});

describe("le tour de jeu", () => {
  const start = (): Table => startRoundWithDeck(seated("a", "b"), stacked("10", "9", "6", "7", "K", "6", "5", "9", "4"));

  test("seul le joueur dont c'est le tour peut agir", () => {
    const table = start();

    expect(codeOf(() => hit(table, "b"))).toBe("not_your_turn");
    expect(codeOf(() => stand(table, "b"))).toBe("not_your_turn");
    expect(codeOf(() => hit(table, "z"))).toBe("not_seated");
  });

  test("rester passe la main ; le dernier qui reste clôt la manche", () => {
    const afterA = stand(start(), "a");

    expect(afterA.turn).toBe(1);
    expect(stand(afterA, "b").phase).toBe("finished");
  });

  test("tirer une carte garde le tour tant que la main est jouable", () => {
    // a: 10 + 6 = 16, tire un 5 -> 21 : s'arrête de lui-même.
    const table = hit(start(), "a");

    expect(table.seats[0]!.hand).toHaveLength(3);
    expect(table.seats[0]!.status).toBe("stood");
    expect(table.turn).toBe(1);
  });

  test("dépasser 21 perd la main et passe au suivant", () => {
    const table = startRoundWithDeck(seated("a", "b"), stacked("10", "9", "6", "7", "K", "6", "K"));
    const after = hit(table, "a");

    expect(after.seats[0]!.status).toBe("bust");
    expect(after.turn).toBe(1);
  });

  test("on ne peut plus agir hors de la phase de jeu", () => {
    const finished = stand(stand(start(), "a"), "b");

    expect(codeOf(() => hit(finished, "a"))).toBe("wrong_phase");
    expect(codeOf(() => sit(start(), "late"))).toBe("wrong_phase");
  });

  test("doubler : mise doublée, une seule carte, la main s'arrête", () => {
    const table = doubleDown(start(), "a");

    expect(table.seats[0]).toMatchObject({ bet: 200, doubled: true, status: "stood" });
    expect(table.seats[0]!.hand).toHaveLength(3);
    expect(table.turn).toBe(1);
  });

  test("doubler n'est permis qu'avec deux cartes", () => {
    const table = startRoundWithDeck(seated("a"), stacked("2", "3", "K", "6", "2"));
    const after = hit(table, "a");

    expect(canDoubleSeat(table, "a")).toBe(true);
    expect(canDoubleSeat(after, "a")).toBe(false);
    expect(codeOf(() => doubleDown(after, "a"))).toBe("cannot_double");
  });
});

describe("le croupier et le règlement", () => {
  test("le croupier tire jusqu'à 17 et chaque joueur est réglé contre lui", () => {
    // a: 10+9 = 19, b: 10+6 = 16 ; croupier: 6+5 = 11 puis tire 7 -> 18.
    const started = startRoundWithDeck(seated("a", "b"), [c("10"), c("10"), c("9"), c("6"), c("6"), c("5"), c("7")]);
    const finished = stand(stand(started, "a"), "b");
    const played = playDealer(finished);

    expect(played.dealer.map((card) => card.rank)).toEqual(["6", "5", "7"]);
    expect(settle(played)).toEqual([
      { memberId: "a", outcome: "win", bet: 100, payout: 200, net: 100 },
      { memberId: "b", outcome: "lose", bet: 100, payout: 0, net: -100 },
    ]);
  });

  test("le croupier ne joue pas si tout le monde a dépassé", () => {
    const started = startRoundWithDeck(seated("a"), [c("10"), c("6"), c("5"), c("5"), c("K"), c("9")]);
    const finished = hit(started, "a");

    expect(finished.seats[0]!.status).toBe("bust");
    expect(playDealer(finished).dealer).toHaveLength(2);
    expect(settle(playDealer(finished))[0]!.outcome).toBe("lose");
  });

  test("une main doublée gagnée paie deux mises de gain", () => {
    // a: 5+6 = 11, double et tire 10 -> 21 ; croupier: 10+8 = 18.
    const started = startRoundWithDeck(seated("a"), [c("5"), c("6"), c("10"), c("8"), c("10")]);
    const result = settle(playDealer(doubleDown(started, "a")))[0]!;

    expect(result).toMatchObject({ outcome: "win", bet: 200, payout: 400, net: 200 });
  });

  test("le règlement n'est possible qu'une fois la manche finie", () => {
    expect(codeOf(() => settle(seated("a")))).toBe("wrong_phase");
    expect(codeOf(() => playDealer(seated("a")))).toBe("wrong_phase");
  });
});

describe("manche suivante", () => {
  test("mêmes joueurs, mains et mises effacées", () => {
    const finished = playDealer(stand(startRoundWithDeck(seated("a"), stacked("10", "9", "K", "7")), "a"));
    const next = nextRound(finished);

    expect(next.phase).toBe("betting");
    expect(next.seats).toEqual([{ memberId: "a", bet: 0, hand: [], doubled: false, status: "betting" }]);
    expect(next.dealer).toHaveLength(0);
  });

  test("avec un vrai mélange, la manche tient ses invariants", () => {
    for (let i = 0; i < 200; i++) {
      let table = startRound(seated("a", "b", "c"), Math.random);

      while (table.phase === "playing") {
        const member = table.seats[table.turn!]!.memberId;
        table = table.seats[table.turn!]!.hand.length < 3 && Math.random() < 0.5 ? hit(table, member) : stand(table, member);
      }

      const results = settle(playDealer(table));

      expect(results).toHaveLength(3);
      for (const result of results) {
        expect(result.payout).toBeGreaterThanOrEqual(0);
        expect(result.net).toBe(result.payout - result.bet);
      }
    }
  });
});
