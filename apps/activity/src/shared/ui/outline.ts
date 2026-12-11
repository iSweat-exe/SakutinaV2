import type { CSSProperties } from "react";

/** Big display text drawn with the design's dark outline behind the fill. */
export const outline = (px: number): CSSProperties => ({ WebkitTextStroke: `${px}px var(--ink)`, paintOrder: "stroke fill" });
