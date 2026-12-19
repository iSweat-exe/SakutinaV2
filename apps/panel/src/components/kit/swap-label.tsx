import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A label that changes with state ("Save" / "Saving…"). Both texts share one grid cell and the hidden one still takes
 * its width, so the button never resizes when the state flips.
 */
export function SwapLabel({
  active,
  idle,
  busy,
  className,
}: Readonly<{ active: boolean; idle: ReactNode; busy: ReactNode; className?: string }>) {
  return (
    <span className={cn("inline-grid justify-items-center", className)}>
      <span className={cn("col-start-1 row-start-1", active && "invisible")} aria-hidden={active || undefined}>
        {idle}
      </span>
      <span className={cn("col-start-1 row-start-1", !active && "invisible")} aria-hidden={!active || undefined}>
        {busy}
      </span>
    </span>
  );
}
