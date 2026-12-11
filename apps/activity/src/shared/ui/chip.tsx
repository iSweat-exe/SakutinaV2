import type { CSSProperties } from "react";

import { chipRing } from "@/shared/lib/colors.ts";

/** A casino chip: striped ring, coloured centre, optional value. Size and shadow come from the parent's CSS class. */
export function Chip({
  color,
  value,
  className = "",
  style,
}: {
  color: string;
  value?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={`chipd ${className}`} style={{ background: chipRing(color), ...style }}>
      <i style={{ background: color }} />
      {value !== undefined && <b>{value}</b>}
    </span>
  );
}
