import type { IconComponent } from "runeicons-react";
import { cn } from "@/lib/utils";
import { IconTile } from "./icon-tile";
import type { Tint } from "./tint";

export type Tile = Readonly<{ icon: IconComponent; tint: Tint; label: string; value: React.ReactNode; note?: React.ReactNode }>;

/** A row of separate figure tiles: icon, big number, short label. Replaces the old divided strip. */
export function StatTiles({ tiles, className }: Readonly<{ tiles: ReadonlyArray<Tile>; className?: string }>) {
  return (
    <div
      className={cn(
        "stagger-in grid grid-cols-1 gap-3 min-[480px]:grid-cols-2",
        tiles.length >= 4 ? "xl:grid-cols-4" : tiles.length === 3 ? "xl:grid-cols-3" : "",
        className,
      )}
    >
      {tiles.map((tile) => (
        <div key={tile.label} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-3 sm:p-4">
          <IconTile icon={tile.icon} tint={tile.tint} size="lg" />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-xs text-muted-foreground">{tile.label}</span>
            <span className="truncate font-display text-xl leading-tight font-semibold tabular-nums sm:text-2xl">{tile.value}</span>
            {tile.note ? <span className="truncate text-xs text-muted-foreground">{tile.note}</span> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
