import { cn } from "@/lib/utils";
import { TINT, type Tint } from "./tint";

/** A small tinted status label, optionally with a dot. */
export function Pill({
  tint = "neutral",
  dot,
  className,
  children,
}: Readonly<{ tint?: Tint; dot?: boolean; className?: string; children: React.ReactNode }>) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        TINT[tint].soft,
        className,
      )}
    >
      {dot ? <span aria-hidden className={cn("size-1.5 rounded-full", TINT[tint].dot)} /> : null}
      {children}
    </span>
  );
}
