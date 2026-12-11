import { describe, expect, test } from "bun:test";

import { tableViewFor } from "@/tables/table-view.ts";
import type { Card } from "@/domain/casino/blackjack.ts";
import { emptyTable, placeBet, playDealer, sit, stand, startRoundWithDeck } from "@/domain/casino/blackjack-table.ts";

const c = (rank: Card["rank"]): Card => ({ rank, suit: "♠" });
const context = { names: new Map([["a", "Ana"]]), balance: 500, limits: { min: 10, max: 2000 } };
const seated = (...ids: string[]) => ids.reduce((table, id) => placeBet(sit(table, id), id, 100), emptyTable());

describe("vue d'une table pour un joueur", () => {
  test("la seconde carte du croupier est cachée tant que la manche court", () => {
    const table = startRoundWithDeck(seated("a"), [c("10"), c("9"), c("K"), c("6"), c("2")]);
    const view = tableViewFor(table, "a", context);

    expect(view.dealer).toEqual([{ rank: "K", suit: "♠" }, null]);
    expect(view.dealerTotal).toBe(10);
    expect(view.turn).toBe("a");
    expect(view.you).toBe("a");
    expect(view.seats[0]).toMatchObject({ name: "Ana", total: 19, outcome: null, net: null });
    expect(view).toMatchObject({ balance: 500, limits: { min: 10, max: 2000 } });
  });

  test("la vue ne contient jamais le jeu restant", () => {
    const table = startRoundWithDeck(seated("a"), [c("10"), c("9"), c("K"), c("6"), c("2"), c("3")]);

    expect(Object.keys(tableViewFor(table, "a", context)).sort()).toEqual([
      "balance",
      "bench",
      "deadline",
      "dealer",
      "dealerTotal",
      "level",
      "limits",
      "phase",
      "ranking",
      "round",
      "seats",
      "turn",
      "you",
    ]);
  });

  test("manche finie : toutes les cartes, les issues et les gains", () => {
    const started = startRoundWithDeck(seated("a"), [c("10"), c("9"), c("K"), c("6"), c("5")]);
    const view = tableViewFor(playDealer(stand(started, "a")), "a", context);

    expect(view.phase).toBe("finished");
    expect(view.dealer.every((card) => card !== null)).toBe(true);
    expect(view.dealerTotal).toBe(21);
    expect(view.seats[0]).toMatchObject({ outcome: "lose", net: -100 });
    expect(view.turn).toBeNull();
  });

  test("un blackjack du croupier est montré aussitôt", () => {
    const view = tableViewFor(startRoundWithDeck(seated("a"), [c("10"), c("9"), c("A"), c("K")]), "a", context);

    expect(view.phase).toBe("finished");
    expect(view.dealer).toEqual([
      { rank: "A", suit: "♠" },
      { rank: "K", suit: "♠" },
    ]);
  });
});
