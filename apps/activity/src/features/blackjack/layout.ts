import type { Reaction } from "@sakutina/activity-protocol";

/** Seat anchors of the design, left to right. */
export const SEAT_POSITIONS = [
  { x: 210, y: 304, sc: 0.9 },
  { x: 480, y: 322, sc: 1.04 },
  { x: 800, y: 322, sc: 0.9 },
  { x: 1070, y: 304, sc: 0.9 },
] as const;

export const REACTIONS: readonly (readonly [Reaction, string])[] = [
  ["🔥", "feu"],
  ["😂", "rire"],
  ["😭", "pleurs"],
  ["👏", "bravo"],
  ["💀", "mort de rire"],
  ["🤑", "jackpot"],
];

/** Where a floating reaction starts for a member: above their seat, or the corner when they are not seated. */
export function reactionOrigin(seatIndex: number): { x: number; y: number } {
  const pos = SEAT_POSITIONS[seatIndex];

  return pos ? { x: pos.x, y: pos.y } : { x: 90, y: 90 };
}
