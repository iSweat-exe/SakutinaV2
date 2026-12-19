import { directionOf, type Handle, type Rect } from "./geometry";

/**
 * Smart snapping, as in design tools: edges and centers of the canvas and of other layers attract a box that is moved or
 * resized (guides are drawn where they line up), equal spacings attract too, and distances to the neighbours are reported
 * so the editor can label them.
 */

/** A guide line: `axis: "x"` is a vertical line at x = `at`, running from `from` to `to` on the y axis. */
export type Guide = Readonly<{ axis: "x" | "y"; at: number; from: number; to: number }>;

/** A measured gap between two boxes: along `axis`, between `from` and `to`, drawn at `at` on the other axis. */
export type Gap = Readonly<{ axis: "x" | "y"; from: number; to: number; at: number; distance: number }>;

export type Snapped = Readonly<{ guides: readonly Guide[]; gaps: readonly Gap[] }>;

export type SnapOptions = Readonly<{ threshold: number; grid: number | null }>;

type Canvas = Readonly<{ width: number; height: number }>;

const EPS = 0.01;

const lines = (start: number, size: number): readonly number[] => [start, start + size / 2, start + size];

const overlap = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 - EPS && a1 > b0 + EPS;

/** The target line closest to any of `points`, within the threshold. */
function nearest(points: readonly number[], targets: readonly number[], threshold: number): number | null {
  let best: number | null = null;

  for (const target of targets) {
    for (const point of points) {
      const delta = target - point;

      if (Math.abs(delta) <= threshold && (best === null || Math.abs(delta) < Math.abs(best))) {
        best = delta;
      }
    }
  }

  return best;
}

type Axis = "x" | "y";

const along = (rect: Rect, axis: Axis) => (axis === "x" ? { start: rect.x, size: rect.w } : { start: rect.y, size: rect.h });
const across = (rect: Rect, axis: Axis) => along(rect, axis === "x" ? "y" : "x");

/** Edge and center lines of the canvas and of the other boxes on one axis. */
function targetsOf(others: readonly Rect[], canvas: Canvas, axis: Axis): readonly number[] {
  return [
    ...lines(0, axis === "x" ? canvas.width : canvas.height),
    ...others.flatMap((box) => lines(along(box, axis).start, along(box, axis).size)),
  ];
}

/**
 * Where equal spacing would put `moving` on one axis: the gap to a box beside it copying a gap that already exists between
 * two other boxes, or centered in the gap between its two nearest neighbours. Only boxes that overlap it on the other axis count.
 */
function spacingDelta(moving: Rect, others: readonly Rect[], axis: Axis, threshold: number): number | null {
  const me = along(moving, axis);
  const related = others.filter((box) => {
    const [a, b] = [across(box, axis), across(moving, axis)];

    return overlap(a.start, a.start + a.size, b.start, b.start + b.size);
  });
  const sorted = [...related].sort((a, b) => along(a, axis).start - along(b, axis).start);
  const gaps: number[] = [];

  for (const [i, a] of sorted.entries()) {
    for (const b of sorted.slice(i + 1)) {
      const gap = along(b, axis).start - (along(a, axis).start + along(a, axis).size);

      if (gap > EPS) {
        gaps.push(gap);
      }
    }
  }

  const before = sorted.filter((box) => along(box, axis).start + along(box, axis).size <= me.start + threshold);
  const after = sorted.filter((box) => along(box, axis).start >= me.start + me.size - threshold);
  const candidates: number[] = [];
  const left = before.at(-1);
  const right = after[0];

  for (const gap of gaps) {
    if (left) candidates.push(along(left, axis).start + along(left, axis).size + gap - me.start);
    if (right) candidates.push(along(right, axis).start - gap - (me.start + me.size));
  }

  if (left && right) {
    const room = along(right, axis).start - (along(left, axis).start + along(left, axis).size);

    if (room >= me.size) {
      candidates.push(along(left, axis).start + along(left, axis).size + (room - me.size) / 2 - me.start);
    }
  }

  return candidates.filter((delta) => Math.abs(delta) <= threshold).sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? null;
}

/** Guide lines and measured gaps for a box where it is: what the editor draws while dragging. */
export function guidesFor(box: Rect, others: readonly Rect[], canvas: Canvas): Snapped {
  const guides: Guide[] = [];
  const gaps: Gap[] = [];

  for (const axis of ["x", "y"] as const) {
    const mine = along(box, axis);
    const span = across(box, axis);
    const seen = new Set<number>();

    for (const point of lines(mine.start, mine.size)) {
      const matched = others.filter((other) =>
        lines(along(other, axis).start, along(other, axis).size).some((line) => Math.abs(line - point) < EPS),
      );
      const onCanvas = lines(0, axis === "x" ? canvas.width : canvas.height).some((line) => Math.abs(line - point) < EPS);
      const key = Math.round(point * 100);

      if ((matched.length === 0 && !onCanvas) || seen.has(key)) {
        continue;
      }

      seen.add(key);
      const from = Math.min(span.start, ...matched.map((other) => across(other, axis).start));
      const to = Math.max(span.start + span.size, ...matched.map((other) => across(other, axis).start + across(other, axis).size));

      guides.push({ axis, at: point, from: onCanvas ? 0 : from, to: onCanvas ? (axis === "x" ? canvas.height : canvas.width) : to });
    }

    // Nearest neighbour on each side that overlaps on the other axis: its distance is shown between the two.
    const neighbours = others.filter((other) =>
      overlap(across(other, axis).start, across(other, axis).start + across(other, axis).size, span.start, span.start + span.size),
    );
    const before = neighbours
      .filter((other) => along(other, axis).start + along(other, axis).size <= mine.start + EPS)
      .sort((a, b) => along(b, axis).start + along(b, axis).size - (along(a, axis).start + along(a, axis).size))[0];
    const after = neighbours
      .filter((other) => along(other, axis).start >= mine.start + mine.size - EPS)
      .sort((a, b) => along(a, axis).start - along(b, axis).start)[0];
    const middle = span.start + span.size / 2;

    if (before) {
      const end = along(before, axis).start + along(before, axis).size;

      if (mine.start - end > EPS) gaps.push({ axis, from: end, to: mine.start, at: middle, distance: mine.start - end });
    }

    if (after) {
      const end = mine.start + mine.size;

      if (along(after, axis).start - end > EPS)
        gaps.push({ axis, from: end, to: along(after, axis).start, at: middle, distance: along(after, axis).start - end });
    }
  }

  return { guides, gaps };
}

/**
 * Snaps a box being moved: to the canvas and other layers' edges and centers first, to equal spacing when no edge is close,
 * then to the grid. Returns the correction to add to the move and what to draw.
 */
export function snapMove(
  moving: Rect,
  others: readonly Rect[],
  canvas: Canvas,
  options: SnapOptions,
): Snapped & Readonly<{ dx: number; dy: number }> {
  const delta = (axis: Axis): number => {
    const mine = along(moving, axis);
    const edge = nearest(lines(mine.start, mine.size), targetsOf(others, canvas, axis), options.threshold);

    if (edge !== null) {
      return edge;
    }

    const spacing = spacingDelta(moving, others, axis, options.threshold);

    if (spacing !== null) {
      return spacing;
    }

    return options.grid ? Math.round(mine.start / options.grid) * options.grid - mine.start : 0;
  };
  const [dx, dy] = [delta("x"), delta("y")];

  return { dx, dy, ...guidesFor({ ...moving, x: moving.x + dx, y: moving.y + dy }, others, canvas) };
}

/**
 * Snaps the pointer while a resize handle is dragged (unrotated boxes): the edge the handle moves attracts to the same
 * lines as in `snapMove`. Returns the corrected pointer.
 */
export function snapResizePointer(
  box: Rect,
  handle: Handle,
  pointer: Readonly<{ x: number; y: number }>,
  others: readonly Rect[],
  canvas: Canvas,
  options: SnapOptions,
): Readonly<{ x: number; y: number }> {
  const [hx, hy] = directionOf(handle);
  const fix = (value: number, direction: number, axis: Axis): number => {
    if (direction === 0) {
      return value;
    }

    const edge = nearest([value], targetsOf(others, canvas, axis), options.threshold);

    if (edge !== null) {
      return value + edge;
    }

    return options.grid ? Math.round(value / options.grid) * options.grid : value;
  };

  return { x: fix(pointer.x, hx, "x"), y: fix(pointer.y, hy, "y") };
}
