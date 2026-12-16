import { describe, expect, test } from "bun:test";

import { keepNewestBalance, shownWallet } from "../../../activity/src/shared/lib/balance.ts";

const view = (balance: number | null, balanceRev: number, you = "a") => ({ you, balance, balanceRev, pot: 0 });

describe("solde affiché par l'Activity", () => {
  test("une vue plus ancienne ne fait pas reculer le solde, le reste de la vue passe", () => {
    const shown = view(900, 10);
    const late = { ...view(1_000, 9), pot: 42 };

    expect(keepNewestBalance(shown, late)).toEqual({ you: "a", balance: 900, balanceRev: 10, pot: 42 });
  });

  test("une vue plus récente ou de même révision remplace la précédente", () => {
    expect(keepNewestBalance(view(900, 10), view(950, 11))).toEqual(view(950, 11));
    expect(keepNewestBalance(view(900, 10), view(900, 10))).toEqual(view(900, 10));
    expect(keepNewestBalance(null, view(5, 1))).toEqual(view(5, 1));
  });

  test("un autre joueur suivi en spectateur a ses propres révisions", () => {
    expect(keepNewestBalance(view(900, 10), view(300, 2, "b"))).toEqual(view(300, 2, "b"));
  });

  test("le portefeuille cache seulement le gain qui n'est pas encore révélé", () => {
    // Stake 100 taken and a win of 600 paid: the server says 1_500, the screen shows 900 until the reels stop.
    expect(shownWallet(1_500, 600)).toBe(900);
    expect(shownWallet(1_500, 0)).toBe(1_500);
    // A /work of +200 landing mid-spin shows at once: the hidden part does not move.
    expect(shownWallet(1_700, 600)).toBe(1_100);
    expect(shownWallet(null, 0)).toBe(0);
  });
});
