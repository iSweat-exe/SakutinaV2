import type { CSSProperties } from "react";

import type { ConfettiPiece } from "@/shared/lib/confetti.ts";

type Variant = "cf" | "cf2" | "st-pc";

/** Pieces fall from the top of the closest positioned ancestor. `cf` drifts by one of three classes, the others by `--dx`. */
export function Confetti({
  pieces,
  variant = "cf",
  zIndex = 55,
}: {
  pieces: readonly ConfettiPiece[];
  variant?: Variant;
  zIndex?: number;
}) {
  return (
    <div style={{ position: "absolute", inset: 0, zIndex, pointerEvents: "none" }}>
      {pieces.map((piece, index) => (
        <i
          key={index}
          className={variant === "cf" ? `cf k${index % 3}` : variant}
          style={{
            left: `${piece.left}%`,
            animationDelay: `${piece.delay}s`,
            animationDuration: `${piece.duration}s`,
            background: piece.color,
            width: piece.width,
            height: piece.height,
            ...(variant === "cf2" ? ({ "--dx": `${piece.dx}px` } as CSSProperties) : null),
          }}
        />
      ))}
    </div>
  );
}
