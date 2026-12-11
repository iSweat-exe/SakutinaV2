import type { IconComponent } from "runeicons-react";
import { cn } from "@/lib/utils";
import { TINT, type Tint } from "./tint";

/** A tinted icon, sized by its box, with no background. Rune icons take only `size`, so the colour comes from the wrapper. */
export function IconTile({
  icon: Icon,
  tint = "neutral",
  size = "md",
  className,
}: Readonly<{ icon: IconComponent; tint?: Tint; size?: "sm" | "md" | "lg"; className?: string }>) {
  const box = size === "sm" ? "size-7 rounded-md" : size === "lg" ? "size-11 rounded-xl" : "size-9 rounded-lg";
  const px = size === "sm" ? 14 : size === "lg" ? 22 : 18;

  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center", box, TINT[tint].tile, className)}>
      <Icon size={px} />
    </span>
  );
}
