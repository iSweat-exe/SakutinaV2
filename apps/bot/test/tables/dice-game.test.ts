import { describe, expect, test } from "bun:test";

import { casinoBank } from "@/tables/casino-bank.ts";
import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { CasinoService } from "@/domain/casino/casino-service.ts";
import type { Throw } from "@/domain/casino/dice-table.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { TableRoom, type RoomOptions } from "@/tables/table-room.ts";
import type { DiceView, ServerMessage } from "@sakutina/activity-protocol";

const GUILD = "g";

async function scene(throws: Throw[], funds = 1_000, members: string[] = ["a", "b"]) {
  let ids = 0;
  const options: RoomOptions = {
    betWindowMs: 30,
    turnMs: 40,
    resultMs: 30,
    deck: () => [],
    newId: () => `d${++ids}`,
    reactionGapMs: 0,
    launchMs: 20,
    dice: { betMs: 80, rollMs: 40, resultMs: 60, roll: () => throws.shift() ?? [1, 1] },
  };
  const economy = new EconomyService(new MemoryEconomyStore());

  for (const id of members) await economy.grantStartingBalance(GUILD, id, funds);

  const room = new TableRoom(GUILD, "v", casinoBank(new CasinoService(economy)), options);
  const seen: Record<string, ServerMessage[]> = Object.fromEntries(members.map((id) => [id, []]));

  for (const id of members) await room.join(id, id.toUpperCase(), { send: (message) => seen[id]!.push(message) });
  for (const id of members) await room.handle(id, { type: "vote", game: "dice" });
  await new Promise((resolve) => setTimeout(resolve, 60));
  for (const id of members) await room.handle(id, { type: "enter" });

  const view = (id: string): DiceView =>
    [...seen[id]!].reverse().find((m): m is Extract<ServerMessage, { type: "dice" }> => m.type === "dice")!.dice;
  const errors = (id: string) => seen[id]!.filter((m) => m.type === "error").map((m) => (m as { code: string }).code);
  const wallet = async (id: string) => (await economy.getAccount(GUILD, id)).wallet;

  return { room, economy, view, errors, wallet };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("dés à plusieurs", () => {
  test("un lancer commun : chacun mise contre le casino, le gain suit la table des multiplicateurs", async () => {
    const { room, view, wallet } = await scene([[3, 4]]);

    await room.handle("a", { type: "dice_ready", bets: { seven: 50, under: 20 } });
    expect(await wallet("a")).toBe(930);
    expect(view("b").players.find((p) => p.memberId === "a")).toMatchObject({ ready: true, total: 70 });
    expect(view("a").phase).toBe("bet");

    await room.handle("b", { type: "dice_ready", bets: { over: 100 } });
    expect(view("a").phase).toBe("roll");
    expect(view("a").dice).toEqual([3, 4]);
    expect(view("a").players.find((p) => p.memberId === "b")?.net).toBeNull();

    await wait(80);
    // Seven pays x5.7 on 50 (285); under loses; over loses.
    expect(await wallet("a")).toBe(930 + 285);
    expect(await wallet("b")).toBe(900);
    expect(view("a").history).toEqual([7]);
    expect(view("a").players.find((p) => p.memberId === "a")?.net).toBe(285 - 70);
    expect(view("b").players.find((p) => p.memberId === "b")?.net).toBe(-100);
    await room.abort();
  });

  test("le lancer part quand tout le monde est prêt ou à l'échéance ; une table vide ne lance rien", async () => {
    const { room, view, wallet } = await scene([[6, 6]]);

    await room.handle("a", { type: "dice_ready", bets: { t12: 10 } });
    expect(view("a").phase).toBe("bet");
    await wait(130);
    expect(view("a").history).toEqual([12]);
    // x34 on 10 chips.
    expect(await wallet("a")).toBe(990 + 340);
    await wait(150);
    expect(view("a").phase).toBe("bet");
    expect(view("a").round).toBe(2);
    await room.abort();
  });

  test("annuler rend la mise ; hors limites, case inconnue ou plafond d'une case : refusé sans rien prélever", async () => {
    const { room, view, errors, wallet } = await scene([[1, 1]]);

    await room.handle("a", { type: "dice_ready", bets: { under: 5 } });
    await room.handle("a", { type: "dice_ready", bets: { nope: 50 } });
    await room.handle("a", { type: "dice_ready", bets: { t2: 60 } });
    await room.handle("a", { type: "dice_ready", bets: { under: 200, over: 200, seven: 200 } });
    await room.handle("a", { type: "dice_ready", bets: {} });
    expect(errors("a")).toEqual(["bet_limits", "bad_bet", "bet_limits", "bet_limits", "no_slip"]);
    expect(await wallet("a")).toBe(1_000);

    await room.handle("a", { type: "dice_ready", bets: { under: 100 } });
    expect(await wallet("a")).toBe(900);
    await room.handle("a", { type: "dice_ready", bets: { under: 100 } });
    expect(errors("a").at(-1)).toBe("seated");
    await room.handle("a", { type: "dice_unready" });
    expect(await wallet("a")).toBe(1_000);
    expect(view("a").mine).toBeNull();
    await room.abort();
  });

  test("l'exposition de la table est plafonnée : une mise qui pourrait ruiner le casino est refusée sans rien prélever", async () => {
    const { room, errors, wallet } = await scene([[1, 1]], 10_000, ["a", "b", "c"]);
    // Worst throw for this slip is 1-1 (the 2, a double, under 7): about 3 000 of net gain for the player.
    const bold = { t2: 55, under: 200, double: 200 };

    await room.handle("a", { type: "dice_ready", bets: bold });
    await room.handle("b", { type: "dice_ready", bets: bold });
    expect(errors("b")).toEqual([]);
    await room.handle("c", { type: "dice_ready", bets: bold });
    expect(errors("c")).toEqual(["table_full"]);
    expect(await wallet("c")).toBe(10_000);

    // A prudent slip still fits next to them.
    await room.handle("c", { type: "dice_ready", bets: { over: 100 } });
    expect(errors("c")).toEqual(["table_full"]);
    await room.abort();
  });

  test("quitter pendant les mises rend la mise ; l'arrêt du bot rend les mises d'un lancer inachevé", async () => {
    const { room, wallet } = await scene([[2, 2]]);

    await room.handle("a", { type: "dice_ready", bets: { seven: 100 } });
    await room.handle("b", { type: "dice_ready", bets: { seven: 100 } });
    // Both ready: the dice are already rolling; the shutdown refunds both stakes.
    await room.abort();
    expect(await wallet("a")).toBe(1_000);
    expect(await wallet("b")).toBe(1_000);
  });
});
