import type { IconComponent } from "runeicons-react";
import { cn } from "@/lib/utils";
import { IconTile } from "./icon-tile";
import type { Tint } from "./tint";

/** A card with an icon header. `flush` removes body padding for tables and row lists. */
export function Section({
  icon,
  tint = "neutral",
  title,
  hint,
  action,
  flush,
  className,
  children,
}: Readonly<{
  icon?: IconComponent;
  tint?: Tint;
  title: string;
  hint?: string;
  action?: React.ReactNode;
  flush?: boolean;
  className?: string;
  children: React.ReactNode;
}>) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-xl border bg-card", className)}>
      <header className="flex items-center gap-3 border-b px-4 py-3">
        {icon ? <IconTile icon={icon} tint={tint} size="sm" /> : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="truncate text-sm leading-tight font-semibold">{title}</h2>
          {hint ? <p className="truncate text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        {action}
      </header>
      <div className={cn(flush ? "" : "p-4")}>{children}</div>
    </section>
  );
}
