import { expect, test } from "bun:test";
import { compact, niceScale, segments, smoothPath } from "./chart-math";

test("niceScale ends on a round number above the max", () => {
  expect(niceScale(87)).toEqual({ top: 100, step: 25, ticks: [0, 25, 50, 75, 100] });
  expect(niceScale(3).top).toBe(3);
  expect(niceScale(48200).top).toBe(50000);
});

test("niceScale copes with an empty series", () => {
  expect(niceScale(0).ticks).toHaveLength(5);
  expect(niceScale(Number.NaN).top).toBeGreaterThan(0);
});

test("compact labels", () => {
  expect(compact(950)).toBe("950");
  expect(compact(1200)).toBe("1.2k");
  expect(compact(50000)).toBe("50k");
  expect(compact(3_000_000)).toBe("3M");
});

test("smoothPath passes through every point", () => {
  const d = smoothPath([
    { x: 0, y: 50 },
    { x: 50, y: 20 },
    { x: 100, y: 80 },
  ]);
  expect(d.startsWith("M0,50")).toBe(true);
  expect(d).toContain("50,20");
  expect(d.endsWith("100,80")).toBe(true);
  expect(smoothPath([])).toBe("");
});

test("segments break the line on missing values", () => {
  expect(segments([1, 2, null, 4, null, null, 7]).map((s) => s.map((p) => p.index))).toEqual([[0, 1], [3], [6]]);
});
