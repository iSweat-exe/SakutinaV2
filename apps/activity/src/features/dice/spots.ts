/** How each spot of the layout looks (the numbers — payout, ceiling — come from the server's view). */
export type SpotLook = Readonly<{ id: string; name: string; sub: string; span: number; height: number; bg: string }>;

const total = (value: number): SpotLook => ({ id: `t${value}`, name: String(value), sub: "Total", span: 2, height: 84, bg: "#fffdf5" });

export const SPOT_LOOKS: readonly SpotLook[] = [
  { id: "under", name: "MOINS DE 7", sub: "2 à 6", span: 5, height: 96, bg: "#3fd8ff" },
  { id: "seven", name: "7", sub: "Exactement", span: 2, height: 96, bg: "#ffcf3f" },
  { id: "over", name: "PLUS DE 7", sub: "8 à 12", span: 5, height: 96, bg: "#ff4f8b" },
  { id: "double", name: "DOUBLE", sub: "Deux dés identiques", span: 12, height: 66, bg: "#b69cff" },
  ...[2, 3, 4, 5, 6, 8, 9, 10, 11, 12].map(total),
];

/** Whether a spot wins on this throw (the server's rule, to light the winning cells). */
export function spotWins(id: string, [a, b]: readonly [number, number]): boolean {
  const sum = a + b;

  if (id === "under") return sum < 7;
  if (id === "over") return sum > 7;
  if (id === "seven") return sum === 7;
  if (id === "double") return a === b;

  return id === `t${sum}`;
}

export const CHIPS = [
  { value: 5, color: "#3fd8ff" },
  { value: 10, color: "#ff4f8b" },
  { value: 25, color: "#3be07a" },
  { value: 100, color: "#8b4dff" },
] as const;

/** Colour of a history square: 7 gold, under 7 cyan, over 7 pink. */
export const historyColor = (sum: number): string => (sum === 7 ? "#ffcf3f" : sum < 7 ? "#3fd8ff" : "#ff4f8b");
