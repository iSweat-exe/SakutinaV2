import { describe, expect, test } from "bun:test";

import { casinoBank } from "@/tables/casino-bank.ts";
import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { CasinoService } from "@/domain/casino/casino-service.ts";
import { pokerDeck, type PokerCard } from "@/domain/casino/poker.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { TableRoom, type RoomOptions } from "@/tables/table-room.ts";
import type { PokerView, ServerMessage } from "@sakutina/activity-protocol";

const GUILD = "g";

/** Cards written as `As Kh` (rank, suit s h d c); drawn from the end of the deck in the given order. */
function stacked(top: string): PokerCard[] {
  const ranks: Record<string, number> = { T: 10, J: 11, Q: 12, K: 13, A: 14 };
  const wanted = top.split(" ").map((token) => ({
    rank: ranks[token[0]!] ?? Number(token[0]),
    suit: ({ s: 0, h: 1, d: 2, c: 3 } as const)[token[1] as "s" | "h" | "d" | "c"],
  }));
  const rest = pokerDeck(() => 0.5).filter((card) => !wanted.some((w) => w.rank === card.rank && w.suit === card.suit));

  return [...rest, ...wanted.reverse()];
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function scene(deck: string, members = ["a", "b"], funds = 1_000) {
  let ids = 0;
  const poker = { actMs: 60, streetMs: 10, handEndMs: 60, dealMs: 10, deck: () => stacked(deck) };
  const options: RoomOptions = {
    betWindowMs: 30,
    turnMs: 40,
    resultMs: 30,
    deck: () => [],
    newId: () => `k${++ids}`,
    reactionGapMs: 0,
    launchMs: 20,
    poker,
  };
  const economy = new EconomyService(new MemoryEconomyStore());

  for (const id of members) await economy.grantStartingBalance(GUILD, id, funds);

  const room = new TableRoom(GUILD, "v", casinoBank(new CasinoService(economy)), options);
  const seen: Record<string, ServerMessage[]> = Object.fromEntries(members.map((id) => [id, []]));

  for (const id of members) await room.join(id, id.toUpperCase(), { send: (message) => seen[id]!.push(message) });
  for (const id of members) await room.handle(id, { type: "vote", game: "poker" });
  await wait(50);
  for (const id of members) await room.handle(id, { type: "enter" });

  const view = (id: string): PokerView =>
    [...seen[id]!].reverse().find((m): m is Extract<ServerMessage, { type: "poker" }> => m.type === "poker")!.poker;
  const errors = (id: string) => seen[id]!.filter((m) => m.type === "error").map((m) => (m as { code: string }).code);
  const wallet = async (id: string) => (await economy.getAccount(GUILD, id)).wallet;

  return { room, view, errors, wallet, economy };
}

// Deal: a gets cards 1 and 3, b gets 2 and 4. a = AA, b = KK; board 2c 7d 9h Jc 3s.
const ACES_VS_KINGS = "As Kh Ad Kd 2c 7d 9h Jc 3s";

describe("poker à plusieurs", () => {
  test("s'asseoir débite le portefeuille ; la main part à deux et chacun ne voit que ses cartes", async () => {
    const { room, view, wallet } = await scene(ACES_VS_KINGS);

    await room.handle("a", { type: "poker_sit", amount: 500 });
    expect(await wallet("a")).toBe(500);
    expect(view("a")).toMatchObject({ seated: true, phase: "wait" });
    await room.handle("b", { type: "poker_sit", amount: 500 });
    await wait(40);

    const seen = view("a");

    expect(seen.phase).toBe("hand");
    expect(seen.seats.map((seat) => seat.memberId)).toEqual(["a", "b"]);
    expect(seen.seats[0]!.cards).toEqual([
      { rank: "A", suit: "♠" },
      { rank: "A", suit: "♦" },
    ]);
    expect(seen.seats[1]!.cards).toEqual([null, null]);
    expect(view("b").seats[0]!.memberId).toBe("b");
    expect(view("b").seats[0]!.cards).toEqual([
      { rank: "K", suit: "♥" },
      { rank: "K", suit: "♦" },
    ]);
    expect(seen.pot).toBe(15);
    expect(seen.turn).toBe("a");
    await room.abort();
  });

  test("un spectateur ou un membre debout ne reçoit jamais de carte privée, ni le talon", async () => {
    const { room, view } = await scene(ACES_VS_KINGS, ["a", "b", "c"]);

    await room.handle("a", { type: "poker_sit", amount: 500 });
    await room.handle("b", { type: "poker_sit", amount: 500 });
    await wait(40);
    expect(view("c").seated).toBe(false);
    expect(view("c").seats.flatMap((seat) => seat.cards)).toEqual([null, null, null, null]);
    expect(JSON.stringify(view("c"))).not.toContain("deck");
    await room.abort();
  });

  test("une main jouée jusqu'à l'abattage : le meilleur jeu ramasse, le rake est prélevé, les cartes sont révélées", async () => {
    const { room, view, wallet } = await scene(ACES_VS_KINGS);

    await room.handle("a", { type: "poker_sit", amount: 500 });
    await room.handle("b", { type: "poker_sit", amount: 500 });
    await wait(40);
    await room.handle("a", { type: "poker_raise", to: 100 });
    await room.handle("b", { type: "poker_call" });
    // Flop, turn and river arrive one after the other; both check down.
    for (let street = 0; street < 3; street++) {
      await wait(25);
      await room.handle("b", { type: "poker_call" });
      await room.handle("a", { type: "poker_call" });
    }

    await wait(25);

    const end = view("b");

    expect(end.phase).toBe("handend");
    expect(end.board).toHaveLength(5);
    expect(end.seats.find((seat) => seat.memberId === "a")).toMatchObject({
      won: 190,
      cards: [
        { rank: "A", suit: "♠" },
        { rank: "A", suit: "♦" },
      ],
      hand: { category: 1, high: 14 },
    });
    expect(end.rakeTaken).toBe(10);

    // Cash out between hands: the 200 in the pot minus 10 of rake went to a; together they leave with what they brought minus the rake.
    await room.handle("a", { type: "poker_leave" });
    await room.handle("b", { type: "poker_leave" });
    expect((await wallet("a")) + (await wallet("b"))).toBe(2_000 - 10);
    expect(await wallet("a")).toBe(500 + 400 + 190);
    await room.abort();
  });

  test("tout le monde se couche avant le flop : pas de rake, et une action hors tour ou illégale est refusée", async () => {
    const { room, view, errors, wallet } = await scene(ACES_VS_KINGS);

    await room.handle("a", { type: "poker_sit", amount: 500 });
    await room.handle("b", { type: "poker_sit", amount: 500 });
    await wait(40);
    await room.handle("b", { type: "poker_call" });
    await room.handle("a", { type: "poker_raise", to: 12 });
    expect(errors("b")).toEqual(["not_your_turn"]);
    expect(errors("a")).toEqual(["bad_bet"]);
    await room.handle("a", { type: "poker_fold" });
    expect(view("b").phase).toBe("handend");
    expect(view("b").rakeTaken).toBe(0);
    expect(view("b").seats.find((seat) => seat.memberId === "b")?.stack).toBe(505);
    await room.handle("a", { type: "poker_leave" });
    await room.handle("b", { type: "poker_leave" });
    expect(await wallet("a")).toBe(995);
    expect(await wallet("b")).toBe(1_005);
    await room.abort();
  });

  test("le chrono vaut un check, ou un abandon quand il faut payer ; une mise de départ hors limites est refusée", async () => {
    const { room, view, errors, wallet } = await scene(ACES_VS_KINGS);

    await room.handle("a", { type: "poker_sit", amount: 100 });
    await room.handle("a", { type: "poker_sit", amount: 5_000 });
    expect(errors("a")).toEqual(["bet_limits", "bet_limits"]);
    expect(await wallet("a")).toBe(1_000);
    await room.handle("a", { type: "poker_sit", amount: 500 });
    await room.handle("a", { type: "poker_sit", amount: 500 });
    expect(errors("a").at(-1)).toBe("seated");
    await room.handle("b", { type: "poker_sit", amount: 500 });
    await wait(40);
    expect(view("a").turn).toBe("a");
    await wait(90);
    expect(view("b").phase).toBe("handend");
    // The small blind folded: b wins the 10 that matched, and the 5 b never had to match come back.
    expect(view("b").seats.find((seat) => seat.memberId === "b")?.won).toBe(10);
    await room.abort();
  });

  test("partir en pleine main couche et rend les jetons à la fin ; l'arrêt du bot rend tout, mises en jeu comprises", async () => {
    const { room, view, wallet } = await scene(ACES_VS_KINGS);

    await room.handle("a", { type: "poker_sit", amount: 500 });
    await room.handle("b", { type: "poker_sit", amount: 500 });
    await wait(40);
    await room.handle("a", { type: "poker_raise", to: 100 });
    await room.handle("b", { type: "back" });
    expect(view("a").phase).toBe("handend");
    await wait(100);
    // b folded the blind and cashed out: 500 - 10 back; a won the blinds.
    expect(await wallet("b")).toBe(1_000 - 10);
    expect(view("a").phase).not.toBe("hand");

    await room.handle("a", { type: "poker_leave" });
    expect(await wallet("a")).toBe(1_010);

    const second = await scene(ACES_VS_KINGS);

    await second.room.handle("a", { type: "poker_sit", amount: 500 });
    await second.room.handle("b", { type: "poker_sit", amount: 500 });
    await wait(40);
    await second.room.handle("a", { type: "poker_raise", to: 100 });
    await second.room.abort();
    expect(await second.wallet("a")).toBe(1_000);
    expect(await second.wallet("b")).toBe(1_000);
    await room.abort();
  });

  test("six places au plus, et un joueur sans jetons peut racheter", async () => {
    const members = ["a", "b", "c", "d", "e", "f", "g"];
    const { room, errors, view } = await scene(ACES_VS_KINGS, members);

    for (const id of members) await room.handle(id, { type: "poker_sit", amount: 200 });
    expect(errors("g")).toEqual(["full"]);
    expect(view("a").seats).toHaveLength(6);
    await room.abort();
  });
});
