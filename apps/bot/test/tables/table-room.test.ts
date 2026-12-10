import { describe, expect, test } from "bun:test";

import type { Card } from "@/domain/casino/blackjack.ts";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { TableRegistry, TableRoom, type RoomOptions, type TableBank } from "@/tables/table-room.ts";
import type { ServerMessage, TableView } from "@sakutina/activity-protocol";

/** In-memory bank: keeps wallets and every write, honouring idempotency keys like the real ledger. */
function fakeBank(wallets: Record<string, number>) {
  const calls: string[] = [];
  const keys = new Set<string>();
  const once = (key: string, apply: () => void) => {
    if (!keys.has(key)) {
      keys.add(key);
      apply();
    }
  };
  const bank: TableBank = {
    limits: async () => ({ enabled: true, min: 10, max: 500 }),
    wallet: async (_guild, member) => wallets[member] ?? 0,
    stake: async (_guild, member, bet, key) => {
      if (bet > (wallets[member] ?? 0)) throw new EconomyError("insufficient_funds");
      if (bet > 500) throw new EconomyError("bet_limits", { min: 10, max: 500 });
      once(key, () => {
        wallets[member] = (wallets[member] ?? 0) - bet;
        calls.push(`stake ${member} ${bet}`);
      });
    },
    double: async (_guild, member, bet, key) => {
      if (bet > (wallets[member] ?? 0)) throw new EconomyError("insufficient_funds");
      once(key, () => {
        wallets[member] = (wallets[member] ?? 0) - bet;
        calls.push(`double ${member} ${bet}`);
      });
    },
    pay: async (_guild, member, outcome, payout, key) => {
      once(key, () => {
        wallets[member] = (wallets[member] ?? 0) + payout;
        calls.push(`pay ${member} ${outcome} ${payout}`);
      });
    },
    refund: async (_guild, member, bet, key) => {
      once(key, () => {
        wallets[member] = (wallets[member] ?? 0) + bet;
        calls.push(`refund ${member} ${bet}`);
      });
    },
  };

  return { bank, wallets, calls };
}

const c = (rank: Card["rank"]): Card => ({ rank, suit: "♠" });
/** Stacked deck: players a then b (two passes), the dealer's two cards, then filler 2s. */
const stacked = (...ranks: Card["rank"][]): Card[] => [...ranks.map(c), ...Array.from({ length: 30 }, () => c("2"))];

const options: RoomOptions = { betWindowMs: 30, turnMs: 40, resultMs: 30, deck: () => stacked("10", "9", "6", "7", "K", "6"), newId: (() => { let n = 0; return () => `r${++n}`; })(), reactionGapMs: 0, launchMs: 30 };

function player(room: TableRoom, id: string) {
  const messages: ServerMessage[] = [];
  const connected = room.join(id, id.toUpperCase(), { send: (message) => messages.push(message) });

  return {
    connected,
    messages,
    last: (): TableView => [...messages].reverse().find((m): m is Extract<ServerMessage, { type: "table" }> => m.type === "table")!.table,
    errors: () => messages.filter((m) => m.type === "error").map((m) => (m as { code: string }).code),
  };
}

/** Polls instead of sleeping a fixed time, so a slow CI machine cannot make a timer test flaky. */
async function until(condition: () => boolean, timeoutMs = 3_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for the condition");

    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
describe("une table partagée", () => {
  test("deux joueurs misent : la manche démarre, l'argent est prélevé et chacun ne voit que ce qu'il doit", async () => {
    const { bank, wallets } = fakeBank({ a: 1000, b: 1000 });
    const room = new TableRoom("g", "ch", bank, options);
    const a = player(room, "a");
    const b = player(room, "b");
    await Promise.all([a.connected, b.connected]);

    await room.handle("a", { type: "sit" });
    await room.handle("b", { type: "sit" });
    await room.handle("a", { type: "bet", amount: 100 });
    expect(room.state.phase).toBe("betting");

    await room.handle("b", { type: "bet", amount: 50 });
    expect(wallets).toEqual({ a: 900, b: 950 });
    expect(room.state.phase).toBe("playing");
    expect(a.last().turn).toBe("a");
    expect(a.last().dealer[1]).toBeNull();
    expect(a.last().balance).toBe(900);
    expect(b.last().balance).toBe(950);
    expect(a.last().seats.map((seat) => seat.name)).toEqual(["A", "B"]);
  });

  test("seul le joueur dont c'est le tour agit ; l'erreur n'arrive qu'à lui", async () => {
    const { bank } = fakeBank({ a: 1000, b: 1000 });
    const room = new TableRoom("g", "ch", bank, options);
    const a = player(room, "a");
    const b = player(room, "b");
    await Promise.all([a.connected, b.connected]);
    for (const id of ["a", "b"]) await room.handle(id, { type: "sit" });
    for (const id of ["a", "b"]) await room.handle(id, { type: "bet", amount: 100 });

    await room.handle("b", { type: "hit" });

    expect(b.errors()).toEqual(["not_your_turn"]);
    expect(a.errors()).toEqual([]);
  });

  test("une mise trop haute ou sans fonds est refusée sans rien prélever", async () => {
    const { bank, wallets } = fakeBank({ a: 60 });
    const room = new TableRoom("g", "ch", bank, options);
    const a = player(room, "a");
    await a.connected;
    await room.handle("a", { type: "sit" });

    await room.handle("a", { type: "bet", amount: 100 });
    await room.handle("a", { type: "bet", amount: 1000 });

    expect(a.errors()).toEqual(["insufficient_funds", "insufficient_funds"]);
    expect(wallets.a).toBe(60);
    expect(room.state.seats[0]!.status).toBe("betting");
  });

  test("la manche d'un seul joueur va jusqu'au règlement et le gain est versé une seule fois", async () => {
    const { bank, wallets, calls } = fakeBank({ a: 1000 });
    const room = new TableRoom("g", "ch", bank, { ...options, resultMs: 1_000, deck: () => stacked("10", "9", "K", "6") });
    const a = player(room, "a");
    await a.connected;
    await room.handle("a", { type: "sit" });
    await room.handle("a", { type: "bet", amount: 100 });
    await room.handle("a", { type: "stand" });

    expect(room.state.phase).toBe("finished");
    expect(a.last().seats[0]).toMatchObject({ outcome: "win", net: 100 });
    expect(wallets.a).toBe(1100);
    expect(calls.filter((call) => call.startsWith("pay"))).toEqual(["pay a win 200"]);
    expect(a.last().balance).toBe(1100);
  });

  test("sans action, le joueur « reste » d'office puis la manche suivante recommence", async () => {
    const { bank } = fakeBank({ a: 1000 });
    const room = new TableRoom("g", "ch", bank, { ...options, resultMs: 300, deck: () => stacked("10", "9", "K", "6") });
    const a = player(room, "a");
    await a.connected;
    await room.handle("a", { type: "sit" });
    await room.handle("a", { type: "bet", amount: 100 });

    await until(() => room.state.phase === "finished");
    await until(() => room.state.phase === "betting");

    expect(room.state.seats[0]!.bet).toBe(0);
  });

  test("la donne part après le délai de mise, sans ceux qui n'ont pas misé", async () => {
    const { bank } = fakeBank({ a: 1000, b: 1000 });
    const room = new TableRoom("g", "ch", bank, { ...options, turnMs: 5_000, deck: () => stacked("10", "6", "K", "6") });
    const a = player(room, "a");
    const b = player(room, "b");
    await Promise.all([a.connected, b.connected]);
    await room.handle("a", { type: "sit" });
    await room.handle("b", { type: "sit" });
    await room.handle("a", { type: "bet", amount: 100 });

    await until(() => room.state.phase === "playing");


    expect(room.state.seats[1]!.hand).toHaveLength(0);
    await room.abort();
  });

  test("se lever avec une mise engagée rend la mise", async () => {
    const { bank, wallets } = fakeBank({ a: 1000, b: 1000 });
    const room = new TableRoom("g", "ch", bank, { ...options, betWindowMs: 5_000 });
    const a = player(room, "a");
    const b = player(room, "b");
    await Promise.all([a.connected, b.connected]);
    await room.handle("a", { type: "sit" });
    await room.handle("b", { type: "sit" });
    await room.handle("a", { type: "bet", amount: 100 });
    expect(wallets.a).toBe(900);

    await room.handle("a", { type: "leave" });

    expect(wallets.a).toBe(1000);
    expect(room.state.seats.map((seat) => seat.memberId)).toEqual(["b"]);
    await room.abort();
  });

  test("l'arrêt du bot rend les mises d'une manche inachevée, une seule fois", async () => {
    const { bank, wallets } = fakeBank({ a: 1000, b: 1000 });
    const registry = new TableRegistry(bank, { ...options, betWindowMs: 5_000, turnMs: 5_000, deck: () => stacked("5", "9", "6", "7", "K", "6") });
    const room = registry.room("g", "ch");
    const a = player(room, "a");
    const b = player(room, "b");
    await Promise.all([a.connected, b.connected]);
    for (const id of ["a", "b"]) await room.handle(id, { type: "sit" });
    for (const id of ["a", "b"]) await room.handle(id, { type: "bet", amount: 100 });
    await room.handle("a", { type: "double" });
    expect(wallets).toEqual({ a: 800, b: 900 });

    await registry.abortAll();
    await registry.abortAll();

    expect(wallets).toEqual({ a: 1000, b: 1000 });
  });

  test("un joueur déconnecté pendant son tour ne fait pas attendre les autres", async () => {
    const { bank } = fakeBank({ a: 1000, b: 1000 });
    const room = new TableRoom("g", "ch", bank, { ...options, turnMs: 5_000 });
    const a = player(room, "a");
    const b = player(room, "b");
    await Promise.all([a.connected, b.connected]);
    for (const id of ["a", "b"]) await room.handle(id, { type: "sit" });
    for (const id of ["a", "b"]) await room.handle(id, { type: "bet", amount: 100 });

    await room.disconnect("a");

    expect(room.state.seats[0]!.status).not.toBe("playing");
    expect(b.last().turn).toBe("b");
    await room.abort();
  });

  test("les tables sont par salon, et disparaissent une fois vides", async () => {
    const { bank } = fakeBank({ a: 1000 });
    const registry = new TableRegistry(bank, options);

    expect(registry.room("g", "ch1")).not.toBe(registry.room("g", "ch2"));
    expect(registry.room("g", "ch1")).toBe(registry.room("g", "ch1"));

    const room = registry.room("g", "ch1");
    const a = player(room, "a");
    await a.connected;
    await room.disconnect("a");
    await registry.room("g", "ch2").disconnect("nobody");

    expect(registry.size).toBe(0);
  });

  describe("salon", () => {
    const hallOf = (messages: ServerMessage[]) => [...messages].reverse().find((m): m is Extract<ServerMessage, { type: "hall" }> => m.type === "hall")!.hall;

    test("la majorité lance le compte à rebours, puis la table s'ouvre", async () => {
      const { bank } = fakeBank({ a: 100, b: 100, c: 100 });
      const room = new TableRoom("g", "v", bank, options);
      const a = player(room, "a");
      const b = player(room, "b");
      const c = player(room, "c");

      await Promise.all([a.connected, b.connected, c.connected]);
      expect(hallOf(a.messages)).toMatchObject({ phase: "voting", need: 2 });

      await room.handle("a", { type: "vote", game: "blackjack" });
      expect(hallOf(a.messages).phase).toBe("voting");

      await room.handle("b", { type: "vote", game: "blackjack" });
      expect(hallOf(a.messages)).toMatchObject({ phase: "launching", game: "blackjack" });

      await until(() => hallOf(a.messages).phase === "open");
    });

    test("perdre la majorité pendant le compte à rebours ramène au vote", async () => {
      const { bank } = fakeBank({ a: 100, b: 100 });
      const room = new TableRoom("g", "v", bank, { ...options, launchMs: 10_000 });
      const a = player(room, "a");
      const b = player(room, "b");

      await Promise.all([a.connected, b.connected]);
      await room.handle("a", { type: "vote", game: "blackjack" });
      await room.handle("b", { type: "vote", game: "blackjack" });
      expect(hallOf(a.messages).phase).toBe("launching");

      await room.handle("b", { type: "unvote" });
      expect(hallOf(a.messages)).toMatchObject({ phase: "voting", launchInMs: null });
      await room.abort();
    });

    test("les réactions sont diffusées à tous, et rien d'autre que les emojis connus", async () => {
      const { bank } = fakeBank({ a: 100, b: 100 });
      const room = new TableRoom("g", "v", bank, options);
      const a = player(room, "a");
      const b = player(room, "b");

      await Promise.all([a.connected, b.connected]);
      await room.handle("a", { type: "react", emoji: "🔥" });
      expect(b.messages.filter((m) => m.type === "react")).toEqual([{ type: "react", memberId: "a", emoji: "🔥" }]);
    });

    test("le classement cumule les gains de la soirée", async () => {
      const { bank } = fakeBank({ a: 100, b: 100 });
      const room = new TableRoom("g", "v", bank, options);
      const a = player(room, "a");
      const b = player(room, "b");

      await Promise.all([a.connected, b.connected]);
      await room.handle("a", { type: "sit" });
      await room.handle("b", { type: "sit" });
      await room.handle("a", { type: "bet", amount: 20 });
      await room.handle("b", { type: "bet", amount: 20 });
      await room.handle("a", { type: "stand" });
      await room.handle("b", { type: "stand" });
      await until(() => a.last().phase === "finished");

      expect(a.last().ranking.map((entry) => entry.memberId).sort()).toEqual(["a", "b"]);
      expect(a.last().round).toBe(1);
      await until(() => a.last().round === 2);
    });
  });
});
