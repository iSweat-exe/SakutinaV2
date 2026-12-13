import { describe, expect, test } from "bun:test";

import { EconomyError } from "@/domain/economy/economy-error.ts";
import { TableRoom, type RoomOptions, type TableBank } from "@/tables/table-room.ts";
import type { ServerMessage, SnakeView } from "@sakutina/activity-protocol";

function setup(wallets: Record<string, number>) {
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
    wallet: async (_g, member) => wallets[member] ?? 0,
    stake: async () => undefined,
    double: async () => undefined,
    pay: async () => undefined,
    refund: async () => undefined,
    snake: {
      limits: async () => ({ min: 10, max: 100 }),
      stake: async (_g, member, bet, key) => {
        if (bet > (wallets[member] ?? 0)) throw new EconomyError("insufficient_funds");
        once(key, () => {
          wallets[member] = (wallets[member] ?? 0) - bet;
          calls.push(`stake ${member} ${bet}`);
        });
      },
      pay: async (_g, member, payout, key) =>
        once(key, () => {
          wallets[member] = (wallets[member] ?? 0) + payout;
          calls.push(`pay ${member} ${payout}`);
        }),
      refund: async (_g, member, bet, key) =>
        once(key, () => {
          wallets[member] = (wallets[member] ?? 0) + bet;
          calls.push(`refund ${member} ${bet}`);
        }),
    },
  };
  let n = 0;
  const options: RoomOptions = {
    betWindowMs: 30,
    turnMs: 40,
    resultMs: 30,
    deck: () => [],
    newId: () => `s${++n}`,
    reactionGapMs: 0,
    launchMs: 30,
    snake: { betMs: 40, countMs: 3, goMs: 3, roundEndMs: 15, tickMs: 5, random: () => 0.5 },
  };

  return { room: new TableRoom("g", "v", bank, options), calls, wallets };
}

async function until(condition: () => boolean, timeoutMs = 4_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for the condition");

    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/** `entering` defaults to everyone: a member who is connected but has not entered the arena does not count as present. */
async function atTheArena(room: TableRoom, ids: string[], entering: string[] = ids) {
  const players = ids.map((id) => {
    const messages: ServerMessage[] = [];

    return { id, messages, connected: room.join(id, id.toUpperCase(), { send: (message) => messages.push(message) }) };
  });

  await Promise.all(players.map((p) => p.connected));
  await room.handle(ids[0]!, { type: "solo", game: "snake" });
  for (const id of entering) await room.handle(id, { type: "enter" });

  return players;
}

const snakeOf = (messages: ServerMessage[]): SnakeView =>
  [...messages].reverse().find((m): m is Extract<ServerMessage, { type: "snake" }> => m.type === "snake")!.snake;

describe("Snake Battle", () => {
  test("seul à l'arène, on ne peut pas se mettre prêt ; rien n'est prélevé", async () => {
    const { room, wallets } = setup({ a: 100, b: 100 });
    const [a] = await atTheArena(room, ["a", "b"], ["a"]);

    await room.handle("a", { type: "snake_ready", bet: 25 });

    expect(a!.messages.filter((m) => m.type === "error")).toContainEqual({ type: "error", code: "need_players" });
    expect(wallets.a).toBe(100);
    expect(snakeOf(a!.messages)).toMatchObject({ phase: "bet", present: 1 });
    await room.abort();
  });

  test("la première mise fixe le montant : une autre est refusée, la cagnotte est la somme des mises", async () => {
    const { room, wallets } = setup({ a: 100, b: 100, c: 100 });
    const [a, , c] = await atTheArena(room, ["a", "b", "c"]);

    await room.handle("a", { type: "snake_ready", bet: 25 });
    await room.handle("b", { type: "snake_ready", bet: 50 });
    expect(wallets).toEqual({ a: 75, b: 100, c: 100 });
    expect(snakeOf(c!.messages)).toMatchObject({ phase: "bet", bet: 25, pot: 25 });

    await room.handle("b", { type: "snake_ready", bet: 25 });
    expect(snakeOf(a!.messages).pot).toBe(50);
    expect(snakeOf(a!.messages).deadline).not.toBeNull();
    await room.abort();
  });

  test("tout le monde prêt lance le compte à rebours puis la manche ; l'arrière-plan reçoit la grille", async () => {
    const { room } = setup({ a: 100, b: 100 });
    const [a, b] = await atTheArena(room, ["a", "b"]);

    await room.handle("a", { type: "snake_ready", bet: 10 });
    await room.handle("b", { type: "snake_ready", bet: 10 });
    expect(snakeOf(a!.messages).phase).toBe("count");

    await until(() => snakeOf(a!.messages).phase === "play");
    const view = snakeOf(b!.messages);

    expect(view.players.map((p) => p.memberId)).toEqual(["a", "b"]);
    expect(view.snakes).toHaveLength(2);
    expect(view.pot).toBe(20);
    await room.abort();
  });

  test("un virage envoyé par un joueur tourne son serpent, et lui seul", async () => {
    const { room } = setup({ a: 100, b: 100 });
    const [a] = await atTheArena(room, ["a", "b"]);

    await room.handle("a", { type: "snake_ready", bet: 10 });
    await room.handle("b", { type: "snake_ready", bet: 10 });
    await until(() => snakeOf(a!.messages).phase === "play");
    await room.handle("a", { type: "snake_dir", dir: 0 });
    await until(() => snakeOf(a!.messages).snakes.find((s) => s.memberId === "a")!.dir === 0);

    expect(snakeOf(a!.messages).snakes.find((s) => s.memberId === "b")!.dir).toBe(3);
    await room.abort();
  });

  test("celui qui quitte en pleine manche perd ; l'autre empoche toute la cagnotte, une seule fois", async () => {
    const { room, calls, wallets } = setup({ a: 100, b: 100 });
    const [a] = await atTheArena(room, ["a", "b"]);

    await room.handle("a", { type: "snake_ready", bet: 25 });
    await room.handle("b", { type: "snake_ready", bet: 25 });
    await until(() => snakeOf(a!.messages).phase === "play");
    await room.handle("b", { type: "back" });

    await until(() => snakeOf(a!.messages).phase === "final");
    expect(snakeOf(a!.messages).final).toEqual([
      { memberId: "a", rank: 1, wins: 1, kills: 0, pay: 50 },
      { memberId: "b", rank: 2, wins: 0, kills: 0, pay: 0 },
    ]);
    expect(wallets).toEqual({ a: 125, b: 75 });
    expect(calls.filter((call) => call.startsWith("pay"))).toEqual(["pay a 50"]);
    await room.abort();
  });

  test("le bot qui s'arrête rend les mises d'un match non terminé", async () => {
    const { room, wallets } = setup({ a: 100, b: 100 });

    await atTheArena(room, ["a", "b"]);
    await room.handle("a", { type: "snake_ready", bet: 25 });
    await room.handle("b", { type: "snake_ready", bet: 25 });
    await room.abort();

    expect(wallets).toEqual({ a: 100, b: 100 });
  });

  test("on retire sa mise avant le départ : elle est rendue", async () => {
    const { room, wallets } = setup({ a: 100, b: 100, c: 100 });

    await atTheArena(room, ["a", "b", "c"]);
    await room.handle("a", { type: "snake_ready", bet: 25 });
    await room.handle("a", { type: "snake_unready" });

    expect(wallets.a).toBe(100);
    await room.abort();
  });

  test("un spectateur reçoit la partie et ne peut pas jouer", async () => {
    const { room } = setup({ a: 100, b: 100, c: 100 });
    const messages: ServerMessage[] = [];

    const [a] = await atTheArena(room, ["a", "b"]);

    await room.join("c", "C", { send: (message) => messages.push(message) });
    await room.handle("a", { type: "snake_ready", bet: 10 });
    await room.handle("b", { type: "snake_ready", bet: 10 });
    await room.handle("c", { type: "watch" });
    await room.handle("c", { type: "snake_ready", bet: 10 });

    expect(messages.filter((m) => m.type === "error")).toContainEqual({ type: "error", code: "spectating" });
    await until(() => snakeOf(a!.messages).phase === "play");
    await until(() => snakeOf(messages).phase === "play");
    expect(snakeOf(messages).players.some((p) => p.memberId === "c")).toBe(false);
    await room.abort();
  });
});
