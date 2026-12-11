/** Where a seat sits on the oval (centre of its pill) and where its bet lands, in stage pixels. */
export type SeatSpot = Readonly<{ x: number; y: number; bx: number; by: number }>;

export const SPOTS: readonly SeatSpot[] = [
  { x: 640, y: 548, bx: 770, by: 440 },
  { x: 150, y: 470, bx: 280, by: 430 },
  { x: 210, y: 230, bx: 340, by: 262 },
  { x: 640, y: 176, bx: 770, by: 218 },
  { x: 1070, y: 230, bx: 940, by: 262 },
  { x: 1130, y: 470, bx: 1000, by: 430 },
];

/** Which spots are used for 2 to 6 players: the table stays balanced. */
export const SEAT_SETS: Readonly<Record<number, readonly number[]>> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};

export const spotFor = (index: number, count: number): SeatSpot =>
  SPOTS[(SEAT_SETS[Math.min(6, Math.max(2, count))] ?? SEAT_SETS[6]!)[index] ?? 0]!;
