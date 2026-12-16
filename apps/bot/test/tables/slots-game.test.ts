import { describe, expect, test } from "bun:test";

import { casinoBank } from "@/tables/casino-bank.ts";
import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { CasinoService } from "@/domain/casino/casino-service.ts";
import { playSlots, theoreticalReturn } from "@/domain/casino/slots.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { TableRoom, type RoomOptions } from "@/tables/table-room.ts";
import type { ServerMessage, SlotsView } from "@sakutina/activity-protocol";

const GUILD = "g";
const options: RoomOptions = {
  betWindowMs: 30,
  turnMs: 40,
  resultMs: 30,
  deck: () => [],
  newId: (() => {
    let n = 0;
    return () => `s${++n}`;
  })(),
  reactionGapMs: 0,
  launchMs: 20,
  slots: { revealMs: 40, lockMs: 30 },
};

async function scene(random: () => number, funds = 1_000) {
  const economy = new EconomyService(new MemoryEconomyStore());

  await economy.grantStartingBalance(GUILD, "a", funds);
  await economy.grantStartingBalance(GUILD, "b", funds);

  const casino = new CasinoService(economy, random);
  const room = new TableRoom(GUILD, "v", casinoBank(casino), options);
  const seen: Record<string, ServerMessage[]> = { a: [], b: [] };

  for (const id of ["a", "b"]) await room.join(id, id.toUpperCase(), { send: (message) => seen[id]!.push(message) });
  for (const id of ["a", "b"]) await room.handle(id, { type: "vote", game: "slots" });
  await new Promise((resolve) => setTimeout(resolve, 60));
  for (const id of ["a", "b"]) await room.handle(id, { type: "enter" });

  const view = (id: string): SlotsView =>
    [...seen[id]!].reverse().find((m): m is Extract<ServerMessage, { type: "slots" }> => m.type === "slots")!.slots;

  return { room, casino, economy, seen, view };
}

describe("machine à sous partagée", () => {
  test("même tirage, même paiement et même cagnotte que /casino slots", async () => {
    // Three 7s: draw 0.99 picks the last symbol (weight 10 of 100) on every reel.
    const { room, economy, view } = await scene(() => 0.99);

    await room.handle("a", { type: "slots_spin", bet: 100 });

    const spin = view("a").spin!;

    expect(spin.reels).toEqual(["seven", "seven", "seven"]);
    expect(spin.payout).toBe(12_000);
    expect(spin.payout).toBe(playSlots(() => 0.99, 100).payout);
    expect((await economy.getAccount(GUILD, "a")).wallet).toBe(1_000 - 100 + 12_000 + spin.jackpot);
    await room.abort();
  });

  test("une perte débite la mise et alimente la cagnotte, comme la commande", async () => {
    // Draws 0, 0.5, 0.99 give a cherry, a lemon and a seven: nothing pays.
    const draws = [0.0, 0.5, 0.99];
    let i = 0;
    const { room, economy, view } = await scene(() => draws[i++ % 3]!);

    await room.handle("a", { type: "slots_spin", bet: 100 });
    expect(view("a").spin!.payout).toBe(0);
    expect((await economy.getAccount(GUILD, "a")).wallet).toBe(900);
    expect(view("a").pot).toBeGreaterThan(0);
    await room.abort();
  });

  test("le gain n'apparaît dans le fil du salon qu'une fois les rouleaux arrêtés, et seul le joueur voit son tirage", async () => {
    const { room, view } = await scene(() => 0);

    await room.handle("a", { type: "slots_spin", bet: 100 });
    expect(view("a").feed).toEqual([]);
    expect(view("b").spin).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(view("b").feed).toHaveLength(1);
    expect(view("b").feed[0]).toMatchObject({ memberId: "a", name: "A", payout: 600 });
    await room.abort();
  });

  test("un seul coup de levier à la fois, des mises hors limites et sans fonds refusées sans rien prélever", async () => {
    const { room, economy, seen } = await scene(() => 0, 50);
    const errors = () => seen.a!.filter((m) => m.type === "error").map((m) => (m as { code: string }).code);

    await room.handle("a", { type: "slots_spin", bet: 5 });
    await room.handle("a", { type: "slots_spin", bet: 60 });
    expect(errors()).toEqual(["bet_limits", "insufficient_funds"]);
    expect((await economy.getAccount(GUILD, "a")).wallet).toBe(50);

    await room.handle("a", { type: "slots_spin", bet: 10 });
    await room.handle("a", { type: "slots_spin", bet: 10 });
    expect(errors().at(-1)).toBe("wrong_phase");
    await new Promise((resolve) => setTimeout(resolve, 50));
    await room.handle("a", { type: "slots_spin", bet: 10 });
    expect(errors()).toHaveLength(3);
    await room.abort();
  });

  test("le solde publié est numéroté, et une poussée plus ancienne qu'une lecture ne l'écrase pas", async () => {
    const { room, economy, view } = await scene(() => 0);
    const before = view("a").balanceRev;

    // The push was stamped before the spin read the wallet: it is older, whatever the order the queue runs them in.
    const spinning = room.handle("a", { type: "slots_spin", bet: 100 });

    room.walletChanged("a", 12_345);
    await spinning;
    await new Promise((resolve) => setTimeout(resolve, 10));

    const real = (await economy.getAccount(GUILD, "a")).wallet;

    expect(view("a").balance).toBe(real);
    expect(view("a").balanceRev).toBeGreaterThan(before);

    // A later push is newer than everything: it applies, with a higher revision.
    const revision = view("a").balanceRev;

    room.walletChanged("a", real + 50);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(view("a").balance).toBe(real + 50);
    expect(view("a").balanceRev).toBeGreaterThan(revision);
    await room.abort();
  });

  test("deux tirages envoyés d'affilée sans attendre : le second est refusé, un seul est joué", async () => {
    const { room, economy, seen } = await scene(() => 0);

    await Promise.all([room.handle("a", { type: "slots_spin", bet: 100 }), room.handle("a", { type: "slots_spin", bet: 100 })]);

    const errors = seen.a!.filter((m) => m.type === "error").map((m) => (m as { code: string }).code);

    expect(errors).toEqual(["wrong_phase"]);
    // 600 comes back from the first spin only (three cherries pay 6x).
    expect((await economy.getAccount(GUILD, "a")).wallet).toBe(1_000 - 100 + 600);
    await room.abort();
  });

  test("la table de gains envoyée est celle des règles, et le rendement théorique reste celui de la commande", async () => {
    const { room, view } = await scene(() => 0);

    expect(view("a").pays).toEqual({ triple: { cherry: 6, lemon: 10, plum: 15, bell: 30, seven: 120 }, twoCherries: 1.6 });
    expect(theoreticalReturn()).toBeLessThan(1);
    await room.abort();
  });
});
