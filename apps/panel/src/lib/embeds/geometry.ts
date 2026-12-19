/** Pure geometry of the embed editor: boxes, corners, resizing and rotation. */

export type Box = Readonly<{ x: number; y: number; w: number; h: number; rotation: number }>;
export type Rect = Readonly<{ x: number; y: number; w: number; h: number }>;
export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const MIN_LAYER_SIZE = 4;

/** Three decimals: layers keep real decimals (1.1 px stays 1.1); the UI shows two. */
export const round = (value: number): number => Math.round(value * 1000) / 1000;

export const rotate = (x: number, y: number, degrees: number): [number, number] => {
  const radians = (degrees * Math.PI) / 180;

  return [x * Math.cos(radians) - y * Math.sin(radians), x * Math.sin(radians) + y * Math.cos(radians)];
};

export const centerOf = (box: Rect): [number, number] => [box.x + box.w / 2, box.y + box.h / 2];

/** The four corners of a possibly rotated box, clockwise from the top-left. */
export function cornersOf(box: Box): [number, number][] {
  const [cx, cy] = centerOf(box);

  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([sx, sy]) => {
    const [rx, ry] = rotate((sx * box.w) / 2, (sy * box.h) / 2, box.rotation);

    return [cx + rx, cy + ry];
  });
}

/** Axis-aligned bounds of boxes, rotation included. */
export function boundsOf(boxes: readonly Box[]): Rect | null {
  const points = boxes.flatMap(cornersOf);

  if (points.length === 0) {
    return null;
  }

  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];

  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const DIRECTION: Readonly<Record<Handle, readonly [number, number]>> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
};

export const directionOf = (handle: Handle): readonly [number, number] => DIRECTION[handle];

export type ResizeOptions = Readonly<{
  /** Keeps the box's ratio: corners scale proportionally, edges scale the other side with them. */
  keepAspect?: boolean;
  /** The opposite side moves the other way, so the center stays (Alt in design tools). */
  fromCenter?: boolean;
}>;

/**
 * New box when `handle` is dragged to `pointer` (canvas coordinates). The opposite side stays where it is, also when the
 * layer is rotated: the pointer is projected on the layer's own axes.
 */
export function resizeBox(box: Box, handle: Handle, pointer: Readonly<{ x: number; y: number }>, options: ResizeOptions = {}): Box {
  const [hx, hy] = DIRECTION[handle];
  const [cx, cy] = centerOf(box);
  const [px, py] = rotate(pointer.x - cx, pointer.y - cy, -box.rotation);
  const fixedX = options.fromCenter ? 0 : (-hx * box.w) / 2;
  const fixedY = options.fromCenter ? 0 : (-hy * box.h) / 2;
  const span = (distance: number) => (options.fromCenter ? distance * 2 : distance);
  let w = hx === 0 ? box.w : Math.max(MIN_LAYER_SIZE, span((px - fixedX) * hx));
  let h = hy === 0 ? box.h : Math.max(MIN_LAYER_SIZE, span((py - fixedY) * hy));

  if (options.keepAspect) {
    const smallest = MIN_LAYER_SIZE / Math.min(box.w, box.h);
    const scale = Math.max(smallest, hx !== 0 && hy !== 0 ? Math.max(w / box.w, h / box.h) : hx !== 0 ? w / box.w : h / box.h);

    [w, h] = [box.w * scale, box.h * scale];
  }

  const localCenterX = hx === 0 || options.fromCenter ? 0 : fixedX + (hx * w) / 2;
  const localCenterY = hy === 0 || options.fromCenter ? 0 : fixedY + (hy * h) / 2;
  const [wx, wy] = rotate(localCenterX, localCenterY, box.rotation);

  return { x: round(cx + wx - w / 2), y: round(cy + wy - h / 2), w: round(w), h: round(h), rotation: box.rotation };
}

/** Rotation after dragging the rotation knob to `pointer`; `step` snaps to multiples of that many degrees. */
export function rotationFrom(box: Box, pointer: Readonly<{ x: number; y: number }>, step?: number): number {
  const [cx, cy] = centerOf(box);
  const degrees = (Math.atan2(pointer.y - cy, pointer.x - cx) * 180) / Math.PI + 90;
  const normalized = (((((step ? Math.round(degrees / step) * step : degrees) + 180) % 360) + 360) % 360) - 180;

  return round(normalized);
}
