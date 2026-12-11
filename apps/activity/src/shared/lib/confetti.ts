export type ConfettiPiece = Readonly<{
  left: number;
  delay: string;
  duration: string;
  color: string;
  width: number;
  height: number;
  dx: number;
}>;

type Recipe = Readonly<{
  count: number;
  /** Fall starts spread over `delay` seconds. */
  delay: number;
  /** Fall lasts `duration[0]` plus up to `duration[1]` seconds. */
  duration: readonly [number, number];
  size: readonly [width: number, height: number];
}>;

const COLORS = ["#ffcf3f", "#ff4f8b", "#3fd8ff", "#8b4dff", "#ffffff", "#3be07a"];

/** Same numbers every time: the confetti must not jump when the screen re-renders. */
const noise = (i: number): number => {
  const x = Math.sin(i * 91.7 + 3.3) * 10_000;

  return x - Math.floor(x);
};

export function makeConfetti({ count, delay, duration, size }: Recipe): readonly ConfettiPiece[] {
  return Array.from({ length: count }, (_, i) => ({
    left: Math.round(noise(i) * 100),
    delay: (noise(i + 50) * delay).toFixed(2),
    duration: (duration[0] + noise(i + 99) * duration[1]).toFixed(2),
    color: COLORS[i % COLORS.length]!,
    width: size[0] + Math.round(noise(i + 7) * 8),
    height: size[1] + Math.round(noise(i + 17) * 10),
    dx: Math.round((noise(i + 21) - 0.5) * 160),
  }));
}

/** Win and jackpot rain; the first 26 pieces are the lighter version. */
export const BIG_CONFETTI = makeConfetti({ count: 44, delay: 1.2, duration: [2.2, 1.6], size: [8, 12] });
export const SMALL_CONFETTI = BIG_CONFETTI.slice(0, 26);
/** Slow rain that loops behind the results screen. */
export const RESULTS_CONFETTI = makeConfetti({ count: 28, delay: 4, duration: [3.5, 2.5], size: [8, 12] });
/** Short burst of the settings preview. */
export const BURST_CONFETTI = makeConfetti({ count: 24, delay: 0.5, duration: [1.1, 0.9], size: [7, 10] });
