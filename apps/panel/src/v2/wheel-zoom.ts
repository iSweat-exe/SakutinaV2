const MAX_STEP = Math.log(1.05);

/** Zoom factor of one wheel event: proportional to the scroll for a trackpad, never more than 5% for a mouse notch. */
export function wheelZoomFactor(event: Pick<WheelEvent, "deltaY" | "deltaMode">): number {
  const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
  return Math.exp(Math.min(MAX_STEP, Math.max(-MAX_STEP, -pixels * 0.002)));
}
