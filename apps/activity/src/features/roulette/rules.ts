/** Pockets of the wheel in the order they sit around it, starting at the zero. */
export const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
export const POCKET_DEG = 360 / 37;

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export type Tone = "g" | "r" | "b";

export const COLOR_NAMES: Readonly<Record<Tone, string>> = { g: "VERT", r: "ROUGE", b: "NOIR" };
export const TONE_COLORS: Readonly<Record<Tone, string>> = { g: "#2fd27a", r: "#ff4f8b", b: "#2a1f4d" };

export const toneOf = (n: number): Tone => (n === 0 ? "g" : RED.has(n) ? "r" : "b");

export const WHEEL_BG = `conic-gradient(${WHEEL_ORDER.map((n, i) => `${TONE_COLORS[toneOf(n)]} ${(i * POCKET_DEG).toFixed(3)}deg ${((i + 1) * POCKET_DEG).toFixed(3)}deg`).join(",")})`;

/** Same tests as the server's (`domain/casino/roulette-table.ts`), only to light up the winning cells. */
export function wins(key: string, n: number): boolean {
  if (key.startsWith("n")) return Number(key.slice(1)) === n;

  if (n === 0) return false;

  switch (key) {
    case "red":
      return toneOf(n) === "r";
    case "black":
      return toneOf(n) === "b";
    case "odd":
      return n % 2 === 1;
    case "even":
      return n % 2 === 0;
    case "low":
      return n <= 18;
    case "high":
      return n >= 19;
    case "d1":
      return n <= 12;
    case "d2":
      return n >= 13 && n <= 24;
    case "d3":
      return n >= 25;
    case "c1":
      return n % 3 === 1;
    case "c2":
      return n % 3 === 2;
    case "c3":
      return n % 3 === 0;
    default:
      return false;
  }
}

export const slipTotal = (slip: Readonly<Record<string, number>>): number =>
  Object.values(slip).reduce((total, amount) => total + amount, 0);
