/** Pastel avatar colours of the design, picked from the Discord id so a player keeps one colour everywhere. */
const PALETTE = ["#ff9ec4", "#ffcf3f", "#7be0ff", "#b69cff", "#9af0a8", "#ffb36b", "#f4e36a"];

export function colorOf(memberId: string): string {
  let hash = 0;

  for (const char of memberId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;

  return PALETTE[hash % PALETTE.length]!;
}

export const initialOf = (name: string): string => (name.trim().charAt(0) || "?").toUpperCase();

/** Chip denominations of the design with their colour, biggest first. */
export const DENOMINATIONS: readonly (readonly [number, string])[] = [
  [100, "#ffcf3f"],
  [25, "#8b4dff"],
  [10, "#3fd8ff"],
  [5, "#ff4f8b"],
];

/** Colour of a chip worth `amount`, by tier. */
export const tierColor = (amount: number): string => (amount >= 100 ? "#ffcf3f" : amount >= 25 ? "#8b4dff" : amount >= 10 ? "#3fd8ff" : "#ff4f8b");

export const chipRing = (color: string): string => `repeating-conic-gradient(#fff 0 15deg,${color} 15deg 30deg)`;
