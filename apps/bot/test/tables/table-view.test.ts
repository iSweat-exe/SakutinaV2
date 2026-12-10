import { describe, expect, test } from "bun:test";

import { tableViewFor } from "@/tables/table-view.ts";
import type { Card } from "@/domain/casino/blackjack.ts";
import { emptyTable, placeBet, playDealer, sit, stand, startRoundWithDeck } from "@/domain/casino/blackjack-table.ts";

const c = (rank: Card["rank"]): Card => ({ rank, suit: "♠" });
const seated = (...ids: string[]) => ids.reduce((table, id) => placeBet(sit(table, id), id, 100), emptyTable());

describe("vue d'une table pour un joueur", () => {
  test("la seconde carte du croupier est cachée tant que la manche court", () => {
    const table = startRoundWithDeck(seated("a"), [c("10"), c("9"), c("K"), c("6"), c("2")]);
    const view = tableViewFor(table, "a");

    expect(view.dealer).toEqual([{ rank: "K", suit: "♠" }, null]);
    expect(view.dealerTotal).toBe(10);
    expect(view.turn).toBe("a");
    expect(view.you).toBe("a");
    expect(view.seats[0]).toMatchObject({ total: 19, outcome: null, net: null });
  });

  test("la vue ne contient jamais le jeu restant", () => {
    const table = startRoundWithDeck(seated("a"), [c("10"), c("9"), c("K"), c("6"), c("2"), c("3")]);

    expect(Object.keys(tableViewFor(table, "a")).sort()).toEqual(["dealer", "dealerTotal", "phase", "seats", "turn", "you"]);
  });

  test("manche finie : toutes les cartes, les issues et les gains", () => {
    const started = startRoundWithDeck(seated("a"), [c("10"), c("9"), c("K"), c("6"), c("5")]);
    const view = tableViewFor(playDealer(stand(started, "a")), "a");

    expect(view.phase).toBe("finished");
    expect(view.dealer.every((card) => card !== null)).toBe(true);
    expect(view.dealerTotal).toBe(21);
    expect(view.seats[0]).toMatchObject({ outcome: "lose", net: -100 });
    expect(view.turn).toBeNull();
  });

  test("un blackjack du croupier est montré aussitôt", () => {
    const view = tableViewFor(startRoundWithDeck(seated("a"), [c("10"), c("9"), c("A"), c("K")]), "a");

    expect(view.phase).toBe("finished");
    expect(view.dealer).toEqual([{ rank: "A", suit: "♠" }, { rank: "K", suit: "♠" }]);
  });
});
