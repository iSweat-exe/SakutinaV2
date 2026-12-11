import type { SnakeBonus, SnakeItemKind } from "@sakutina/activity-protocol";

/** One colour per start slot, the same on the grid, the player cards and the results. */
const SLOT_COLORS = ["#ffcf3f", "#ff7eb6", "#3fd8ff", "#b69cff", "#6fe38a", "#ff9f5a", "#ff5a5a", "#ffffff"] as const;

export const slotColor = (slot: number): string => SLOT_COLORS[slot % SLOT_COLORS.length]!;

/** Side of a grid cell in pixels (the grid is 40 × 22). */
export const CELL = 25;

export const BET_COLORS: Readonly<Record<number, string>> = { 10: "#3fd8ff", 25: "#3be07a", 50: "#8b4dff", 100: "#ff4f8b" };

export const ITEM_NAMES: Readonly<Record<SnakeBonus, string>> = { speed: "Vitesse", grow: "Taille +", shrink: "Taille −" };

export const LEGEND: readonly Readonly<{ kind: SnakeItemKind; title: string; sub: string }>[] = [
  { kind: "speed", title: "Vitesse", sub: "bonus" },
  { kind: "grow", title: "Taille +", sub: "bonus" },
  { kind: "shrink", title: "Taille −", sub: "bonus" },
  { kind: "slow", title: "Ralenti", sub: "malus" },
  { kind: "inv", title: "Inversé", sub: "malus" },
  { kind: "food", title: "Pomme", sub: "+1 case" },
];

const isMalus = (kind: SnakeItemKind): boolean => kind === "slow" || kind === "inv";

export const itemClass = (kind: SnakeItemKind): string =>
  `sn-it sn-${kind}${kind === "food" ? "" : isMalus(kind) ? " sn-mal" : " sn-bonus"}`;

/** Arrow keys, ZQSD (French keyboards), WASD and QAD: 0 up, 1 right, 2 down, 3 left. */
export const KEYS: Readonly<Record<string, 0 | 1 | 2 | 3>> = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3,
  z: 0,
  Z: 0,
  w: 0,
  W: 0,
  d: 1,
  D: 1,
  s: 2,
  S: 2,
  q: 3,
  Q: 3,
  a: 3,
  A: 3,
};
