export interface Scale {
  top: number;
  step: number;
  ticks: number[];
}

/**
 * A y axis that ends on a round number: 0 at the baseline, then 3 to 5 gridlines. Among the round steps the one that
 * wastes the least headroom wins (a 48k peak gets a 50k axis, not an 80k one); `count` is the preferred number.
 */
export function niceScale(max: number, count = 4): Scale {
  if (!Number.isFinite(max) || max <= 0) return { top: count, step: 1, ticks: Array.from({ length: count + 1 }, (_, i) => i) };
  let best: { step: number; n: number } | null = null;
  for (const n of [count, count + 1, count - 1]) {
    const raw = max / n;
    const magnitude = 10 ** Math.floor(Math.log10(raw));
    const normalized = raw / magnitude;
    const factor = [1, 2, 2.5, 5, 10].find((f) => normalized <= f + 1e-9) ?? 10;
    const step = factor * magnitude;
    if (!best || step * n < best.step * best.n - 1e-9) best = { step, n };
  }
  const { step, n } = best ?? { step: 1, n: count };
  return { top: step * n, step, ticks: Array.from({ length: n + 1 }, (_, i) => i * step) };
}

/** Compact axis labels in the mono font: 950, 1.2k, 3M. */
export function compact(value: number): string {
  const abs = Math.abs(value);
  const trim = (n: number) => String(Math.round(n * 10) / 10);
  if (abs >= 1e6) return `${trim(value / 1e6)}M`;
  if (abs >= 1e3) return `${trim(value / 1e3)}k`;
  return trim(value);
}

export interface Point {
  x: number;
  y: number;
}

/** Catmull-Rom spline through the points, as cubic Beziers (the smoothed line of the design's area chart). */
export function smoothPath(points: readonly Point[]): string {
  if (points.length === 0) return "";
  const f = (n: number) => Math.round(n * 100) / 100;
  let d = `M${f(points[0].x)},${f(points[0].y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(p2.x)},${f(p2.y)}`;
  }
  return d;
}

/** Consecutive runs of defined values: a missing day breaks the line instead of drawing a zero. */
export function segments<T>(values: ReadonlyArray<T | null>): Array<Array<{ index: number; value: T }>> {
  const out: Array<Array<{ index: number; value: T }>> = [];
  let run: Array<{ index: number; value: T }> = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (run.length) out.push(run);
      run = [];
    } else {
      run.push({ index, value });
    }
  });
  if (run.length) out.push(run);
  return out;
}
