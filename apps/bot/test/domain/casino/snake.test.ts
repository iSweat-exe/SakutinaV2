import { describe, expect, test } from "bun:test";

import { BASE_MS, GRID_W, ROUND_MS, SnakeRound, rank, shares, type Dir, type RoundEvent } from "@/domain/casino/snake.ts";

/** Plays `ms` of game in steps small enough to keep one step per snake at a time. */
function play(round: SnakeRound, ms: number): void {
  for (let t = 0; t < ms; t += 10) round.advance(10);
}

/** Deterministic but varied: a constant source would drop every item on the same cell. */
function seeded(): () => number {
  let state = 12345;

  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;

    return state / 2147483648;
  };
}

/** One step of a normal-speed snake (a single advance is capped at 100 ms, below one step). */
function step(round: SnakeRound): RoundEvent[] {
  return [...round.advance(60), ...round.advance(60)];
}

describe("Snake Battle : une manche", () => {
  test("les serpents partent de leur case, vers l'intérieur de la grille", () => {
    const round = new SnakeRound(["a", "b"], seeded());

    expect(round.snake("a")!.cells[0]).toEqual({ x: 5, y: 4 });
    expect(round.snake("a")!.cells).toHaveLength(4);
    expect(round.snake("b")!.cells[0]).toEqual({ x: 34, y: 17 });
    expect(round.items.filter((item) => item.kind === "food")).toHaveLength(3);
  });

  test("un serpent avance d'une case toutes les 115 ms", () => {
    const round = new SnakeRound(["a"], seeded());

    play(round, BASE_MS * 3 + 5);
    expect(round.snake("a")!.cells[0]).toEqual({ x: 8, y: 4 });
  });

  test("les bords sont traversés : on réapparaît de l'autre côté", () => {
    const round = new SnakeRound(["a"], seeded());
    const events: RoundEvent[] = [];

    for (let i = 0; i < 40; i++) events.push(...step(round));

    expect(events.some((event) => event.type === "wrap")).toBe(true);
    expect(round.snake("a")!.alive).toBe(true);
  });

  test("un demi-tour est ignoré, un virage est mis en file et pris au pas suivant", () => {
    const round = new SnakeRound(["a"], seeded());

    round.turn("a", 3);
    round.turn("a", 0);
    step(round);

    expect(round.snake("a")!.dir).toBe(0);
    expect(round.snake("a")!.cells[0]).toEqual({ x: 5, y: 3 });
  });

  test("les commandes sont inversées pendant l'effet « inversé »", () => {
    const round = new SnakeRound(["a"], seeded());

    round.snake("a")!.fx.inv = 5_000;
    round.turn("a", 0);
    step(round);

    expect(round.snake("a")!.dir).toBe(2);
  });

  test("mordre son propre corps élimine sans tueur", () => {
    const round = new SnakeRound(["a"], seeded());
    const snake = round.snake("a")!;

    snake.grow = 10;

    for (const dir of [0, 3] as Dir[]) {
      round.turn("a", dir);
      step(round);
    }

    round.turn("a", 2);
    const events = step(round);

    expect(snake.alive).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: "kill", victim: "a", killer: null, how: "bite" }));
  });

  test("foncer dans un autre serpent l'élimine et compte une victime pour son propriétaire", () => {
    const round = new SnakeRound(["a", "b"], seeded());
    const a = round.snake("a")!;
    const b = round.snake("b")!;

    b.cells = [
      { x: 10, y: 5 },
      { x: 10, y: 6 },
      { x: 10, y: 7 },
    ];
    b.acc = -1_000_000;
    a.cells = [
      { x: 9, y: 6 },
      { x: 8, y: 6 },
      { x: 7, y: 6 },
      { x: 6, y: 6 },
    ];
    a.dir = 1;

    const events = step(round);

    expect(a.alive).toBe(false);
    expect(b.kills).toBe(1);
    expect(events).toContainEqual(expect.objectContaining({ type: "kill", victim: "a", killer: "b", how: "hit" }));
    expect(round.outcome()).toEqual({ over: true, winner: "b", reason: "last" });
  });

  test("tête contre tête : les deux meurent, personne ne marque", () => {
    const round = new SnakeRound(["a", "b"], seeded());
    const a = round.snake("a")!;
    const b = round.snake("b")!;

    a.cells = [
      { x: 9, y: 5 },
      { x: 8, y: 5 },
      { x: 7, y: 5 },
    ];
    a.dir = 1;
    b.cells = [
      { x: 10, y: 5 },
      { x: 11, y: 5 },
      { x: 12, y: 5 },
    ];
    b.dir = 3;
    b.acc = -1_000_000;
    step(round);

    expect(a.alive || b.alive).toBe(false);
    expect(a.kills + b.kills).toBe(0);
    expect(round.outcome()).toEqual({ over: true, winner: null, reason: "none" });
  });

  test("une pomme fait grandir ; un bonus se garde dans un seul emplacement, un malus se consomme", () => {
    const round = new SnakeRound(["a"], seeded());
    const snake = round.snake("a")!;

    round.items = [
      { id: 1, kind: "food", x: 6, y: 4 },
      { id: 2, kind: "speed", x: 7, y: 4 },
      { id: 3, kind: "grow", x: 8, y: 4 },
      { id: 4, kind: "slow", x: 9, y: 4 },
    ];
    for (let i = 0; i < 6; i++) step(round);

    expect(snake.cells.length).toBeGreaterThanOrEqual(5);
    expect(snake.held).toBe("speed");
    expect(round.items.map((item) => item.kind)).toEqual(["grow"]);
    expect(snake.fx.slow).toBeGreaterThan(0);

    round.use("a");
    expect(snake.held).toBeNull();
    expect(snake.fx.speed).toBeGreaterThan(0);
  });

  test("le bonus « raccourcir » ne descend jamais sous 3 cases", () => {
    const round = new SnakeRound(["a"], seeded());
    const snake = round.snake("a")!;

    snake.held = "shrink";
    round.use("a");

    expect(snake.cells).toHaveLength(3);
  });

  test("au bout du temps, le plus long gagne ; à égalité personne", () => {
    const round = new SnakeRound(["a", "b"], seeded());

    round.timeLeft = 0;
    round.snake("a")!.cells.push({ x: 0, y: 0 });
    expect(round.outcome()).toEqual({ over: true, winner: "a", reason: "time" });

    round.snake("b")!.cells.push({ x: 1, y: 1 });
    expect(round.outcome()).toEqual({ over: true, winner: null, reason: "time" });
  });

  test("la manche dure 60 s et ne s'arrête pas avant avec deux survivants", () => {
    const round = new SnakeRound(["a", "b"], seeded());

    expect(round.timeLeft).toBe(ROUND_MS);
    expect(round.outcome()).toEqual({ over: false });
    expect(GRID_W).toBe(40);
  });

  test("un joueur parti disparaît sans tueur", () => {
    const round = new SnakeRound(["a", "b"], seeded());

    round.eliminate("a");

    expect(round.snake("a")!.cells).toEqual([]);
    expect(round.outcome()).toEqual({ over: true, winner: "b", reason: "last" });
  });
});

describe("Snake Battle : classement et cagnotte", () => {
  test("manches gagnées d'abord, puis victimes ; l'égalité parfaite partage", () => {
    const { order, top } = rank([
      { memberId: "a", wins: 1, kills: 3 },
      { memberId: "b", wins: 2, kills: 0 },
      { memberId: "c", wins: 1, kills: 3 },
    ]);

    expect(order.map((entry) => entry.memberId)).toEqual(["b", "a", "c"]);
    expect(top.map((entry) => entry.memberId)).toEqual(["b"]);
    expect(
      rank([
        { memberId: "a", wins: 1, kills: 1 },
        { memberId: "b", wins: 1, kills: 1 },
      ]).top,
    ).toHaveLength(2);
  });

  test("le partage ne perd aucun jeton", () => {
    expect(shares(100, 3)).toEqual([34, 33, 33]);
    expect(shares(90, 1)).toEqual([90]);
    expect(shares(50, 0)).toEqual([]);
  });
});
