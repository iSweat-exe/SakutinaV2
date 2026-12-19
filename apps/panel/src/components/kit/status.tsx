import { cn } from "@/lib/utils";
import { isStateTint, TINT, type Tint } from "./tint";

/**
 * A short label or state, written as text: no capsule, no border, no fill. With `dot` it reads as a state (a coloured
 * dot, then the text in the normal colour); without it, as a quiet note, coloured only when the tint is a state
 * (green, amber, rose), e.g. a gain or a loss.
 */
export function Status({
  tint = "neutral",
  dot,
  className,
  children,
}: Readonly<{ tint?: Tint; dot?: boolean; className?: string; children: React.ReactNode }>) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs whitespace-nowrap tabular-nums",
        dot ? "text-foreground" : isStateTint(tint) ? TINT[tint].text : "text-muted-foreground",
        className,
      )}
    >
      {dot ? <span aria-hidden className={cn("size-1.5 rounded-full", TINT[tint].dot)} /> : null}
      {children}
    </span>
  );
}
