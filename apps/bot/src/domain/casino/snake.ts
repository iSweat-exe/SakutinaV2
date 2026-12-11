import { randomInt, type Random } from "./casino-rules.ts";

/** Rules of Snake Battle: one round of a shared grid, as pure state advanced by explicit elapsed time. */

export const GRID_W = 40;
export const GRID_H = 22;
/** Time a snake takes to cross one cell at normal speed. */
export const BASE_MS = 115;
export const ROUND_MS = 60_000;
export const START_LEN = 4;
export const MIN_LEN = 3;
export const GROW_BONUS = 6;
export const SHRINK_BONUS = 6;
export const MAX_FOOD = 3;
export const MAX_SPECIAL = 4;
/** Effects last this long, in ms. `inv` is the inverted controls malus. */
export const FX_MS = { speed: 4_000, slow: 5_000, inv: 5_000 } as const;
const SPEED_FACTOR = 0.62;
const SLOW_FACTOR = 1.7;
/** A long stall (a paused process) must not teleport snakes across the grid. */
const MAX_STEP_MS = 100;
const QUEUE_MAX = 2;

/** 0 up, 1 right, 2 down, 3 left. */
export type Dir = 0 | 1 | 2 | 3;
export type Bonus = "speed" | "grow" | "shrink";
export type ItemKind = "food" | Bonus | "slow" | "inv";
export type Cell = Readonly<{ x: number; y: number }>;
export type Item = Readonly<{ id: number; kind: ItemKind; x: number; y: number }>;

const DX = [0, 1, 0, -1] as const;
const DY = [-1, 0, 1, 0] as const;

/** Where the eight snakes start, in order of seat. */
export const SLOTS: readonly Readonly<{ x: number; y: number; d: Dir }>[] = [
  { x: 5, y: 4, d: 1 },
  { x: 34, y: 17, d: 3 },
  { x: 5, y: 17, d: 1 },
  { x: 34, y: 4, d: 3 },
  { x: 5, y: 11, d: 1 },
  { x: 34, y: 10, d: 3 },
  { x: 14, y: 2, d: 2 },
  { x: 25, y: 19, d: 0 },
];

export type Snake = {
  readonly id: string;
  /** Head first. */
  cells: Cell[];
  dir: Dir;
  /** Turns waiting for the next steps. */
  queue: Dir[];
  alive: boolean;
  /** Cells still to add at the tail as the snake moves. */
  grow: number;
  /** Time carried over towards the next step. */
  acc: number;
  held: Bonus | null;
  /** Milliseconds left of each effect. */
  fx: { speed: number; slow: number; inv: number };
  kills: number;
};

export type RoundEvent =
  | Readonly<{ type: "kill"; victim: string; killer: string | null; how: "bite" | "head" | "hit"; x: number; y: number }>
  | Readonly<{ type: "pick"; memberId: string; kind: ItemKind }>
  | Readonly<{ type: "use"; memberId: string; bonus: Bonus }>
  | Readonly<{ type: "wrap"; memberId: string }>;

export type RoundOutcome = Readonly<{ over: false }> | Readonly<{ over: true; winner: string | null; reason: "last" | "time" | "none" }>;

export class SnakeRound {
  readonly snakes: Snake[];
  items: Item[] = [];
  timeLeft = ROUND_MS;
  private spawnIn = 1_200;
  private seq = 0;

  constructor(
    ids: readonly string[],
    private readonly random: Random,
  ) {
    this.snakes = ids.map((id, index) => {
      const slot = SLOTS[index % SLOTS.length]!;

      return {
        id,
        cells: Array.from({ length: START_LEN }, (_, k) => ({ x: slot.x - DX[slot.d] * k, y: slot.y - DY[slot.d] * k })),
        dir: slot.d,
        queue: [],
        alive: true,
        grow: 0,
        acc: 0,
        held: null,
        fx: { speed: 0, slow: 0, inv: 0 },
        kills: 0,
      };
    });

    for (let i = 0; i < MAX_FOOD; i++) this.spawn("food");
  }

  snake(id: string): Snake | undefined {
    return this.snakes.find((snake) => snake.id === id);
  }

  /** A turn asked by a player, as pressed: inverted controls are applied here, and a U-turn is ignored. */
  turn(id: string, pressed: Dir): void {
    const snake = this.snake(id);

    if (!snake?.alive) return;

    const dir = snake.fx.inv > 0 ? (((pressed + 2) % 4) as Dir) : pressed;
    const last = snake.queue.at(-1) ?? snake.dir;

    if (dir === last || dir === (((last + 2) % 4) as Dir)) return;

    if (snake.queue.length < QUEUE_MAX) snake.queue.push(dir);
  }

  /** Spends the held bonus; refused (`false`) when there is none. */
  use(id: string): RoundEvent[] {
    const snake = this.snake(id);

    if (!snake?.alive || snake.held === null) return [];

    const bonus = snake.held;

    snake.held = null;

    if (bonus === "speed") snake.fx.speed = FX_MS.speed;
    else if (bonus === "grow") snake.grow += GROW_BONUS;
    else {
      for (let n = SHRINK_BONUS; n > 0 && snake.cells.length > MIN_LEN; n--) snake.cells.pop();
    }

    return [{ type: "use", memberId: id, bonus }];
  }

  /** A player who left: their snake disappears like a dead one, without a killer. */
  eliminate(id: string): void {
    const snake = this.snake(id);

    if (snake?.alive) {
      snake.alive = false;
      snake.cells = [];
    }
  }

  advance(elapsedMs: number): RoundEvent[] {
    const dt = Math.min(Math.max(elapsedMs, 0), MAX_STEP_MS);
    const events: RoundEvent[] = [];

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.spawnIn -= dt;

    if (this.spawnIn <= 0) {
      const food = this.items.filter((item) => item.kind === "food").length;

      if (food < MAX_FOOD) this.spawn("food");
      else if (this.items.length - food < MAX_SPECIAL) this.spawn("special");

      this.spawnIn = 1_800 + this.random() * 1_400;
    }

    for (const snake of this.snakes) {
      if (!snake.alive) continue;

      snake.fx.speed = Math.max(0, snake.fx.speed - dt);
      snake.fx.slow = Math.max(0, snake.fx.slow - dt);
      snake.fx.inv = Math.max(0, snake.fx.inv - dt);
      snake.acc += dt;

      for (let guard = 0; snake.alive && guard < 3; guard++) {
        const per = BASE_MS * (snake.fx.speed > 0 ? SPEED_FACTOR : 1) * (snake.fx.slow > 0 ? SLOW_FACTOR : 1);

        if (snake.acc < per) break;

        snake.acc -= per;
        this.step(snake, events);
      }
    }

    return events;
  }

  outcome(): RoundOutcome {
    const alive = this.snakes.filter((snake) => snake.alive);

    if (alive.length <= 1) return { over: true, winner: alive[0]?.id ?? null, reason: alive.length === 1 ? "last" : "none" };

    if (this.timeLeft > 0) return { over: false };

    const longest = Math.max(...alive.map((snake) => snake.cells.length));
    const leaders = alive.filter((snake) => snake.cells.length === longest);

    return { over: true, winner: leaders.length === 1 ? leaders[0]!.id : null, reason: "time" };
  }

  private step(snake: Snake, events: RoundEvent[]): void {
    while (snake.queue.length > 0) {
      const dir = snake.queue.shift()!;

      if (dir !== snake.dir && dir !== (((snake.dir + 2) % 4) as Dir)) {
        snake.dir = dir;

        break;
      }
    }

    const head = snake.cells[0]!;
    let x = head.x + DX[snake.dir];
    let y = head.y + DY[snake.dir];
    let wrapped = false;

    if (x < 0) [x, wrapped] = [GRID_W - 1, true];
    else if (x >= GRID_W) [x, wrapped] = [0, true];

    if (y < 0) [y, wrapped] = [GRID_H - 1, true];
    else if (y >= GRID_H) [y, wrapped] = [0, true];

    if (wrapped) events.push({ type: "wrap", memberId: snake.id });

    const hit = this.occupant(x, y, snake);

    if (hit) {
      if (hit.owner !== snake && hit.head) {
        this.kill(hit.owner, null, "head", events);
        this.kill(snake, null, "head", events);
      } else {
        this.kill(snake, hit.owner === snake ? null : hit.owner, hit.owner === snake ? "bite" : "hit", events);
      }

      return;
    }

    snake.cells.unshift({ x, y });

    if (snake.grow > 0) snake.grow--;
    else snake.cells.pop();

    const index = this.items.findIndex((item) => item.x === x && item.y === y);

    if (index >= 0) this.pick(snake, this.items.splice(index, 1)[0]!, events);
  }

  /** Who sits on a cell; a snake's own tail does not count while it is about to leave the cell. */
  private occupant(x: number, y: number, mover: Snake | null): Readonly<{ owner: Snake; head: boolean }> | null {
    for (const snake of this.snakes) {
      if (!snake.alive) continue;

      for (let i = 0; i < snake.cells.length; i++) {
        const cell = snake.cells[i]!;

        if (cell.x !== x || cell.y !== y) continue;
        if (snake === mover && i === snake.cells.length - 1 && snake.grow === 0) continue;

        return { owner: snake, head: i === 0 };
      }
    }

    return null;
  }

  private kill(snake: Snake, killer: Snake | null, how: "bite" | "head" | "hit", events: RoundEvent[]): void {
    if (!snake.alive) return;

    const head = snake.cells[0]!;

    snake.alive = false;
    snake.cells = [];

    if (killer) killer.kills++;

    events.push({ type: "kill", victim: snake.id, killer: killer?.id ?? null, how, x: head.x, y: head.y });
  }

  private pick(snake: Snake, item: Item, events: RoundEvent[]): void {
    events.push({ type: "pick", memberId: snake.id, kind: item.kind });

    if (item.kind === "food") {
      snake.grow += 1;
    } else if (item.kind === "slow") {
      snake.fx.slow = FX_MS.slow;
    } else if (item.kind === "inv") {
      snake.fx.inv = FX_MS.inv;
    } else if (snake.held !== null) {
      // One slot only: the bonus stays on the ground for someone else.
      this.items.push(item);
    } else {
      snake.held = item.kind;
    }
  }

  private spawn(kind: "food" | "special"): void {
    for (let attempt = 0; attempt < 80; attempt++) {
      const x = randomInt(this.random, GRID_W);
      const y = randomInt(this.random, GRID_H);

      if (this.occupant(x, y, null) || this.items.some((item) => item.x === x && item.y === y)) continue;

      let itemKind: ItemKind = "food";

      if (kind === "special") {
        const r = this.random();

        itemKind = r < 0.22 ? "speed" : r < 0.42 ? "grow" : r < 0.58 ? "shrink" : r < 0.8 ? "slow" : "inv";
      }

      this.items.push({ id: ++this.seq, kind: itemKind, x, y });

      return;
    }
  }
}

export type Standing = Readonly<{ memberId: string; wins: number; kills: number }>;

/** Ranking by round wins, then by kills; whoever is still level at the top shares the pot. */
export function rank(standings: readonly Standing[]): Readonly<{ order: readonly Standing[]; top: readonly Standing[] }> {
  const order = [...standings].sort((a, b) => b.wins - a.wins || b.kills - a.kills);
  const first = order[0];
  const top = first ? order.filter((entry) => entry.wins === first.wins && entry.kills === first.kills) : [];

  return { order, top };
}

/** Pot split among the winners; the remainder of an uneven split goes to the first of them (nothing is lost). */
export function shares(pot: number, winners: number): readonly number[] {
  if (winners <= 0) return [];

  const each = Math.floor(pot / winners);

  return Array.from({ length: winners }, (_, i) => (i === 0 ? each + (pot - each * winners) : each));
}
