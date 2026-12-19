"use client";

import { Plus } from "runeicons-react";
import { BLOCK_META } from "@/components/automation/nodes";
import { IconTile } from "@/components/kit/icon-tile";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BLOCK_LABELS, BLOCK_TYPES, LIMITS, type BlockType } from "@/lib/automation/graph";

/** What a block dragged from the palette carries, so the canvas knows it is one of ours. */
export const DRAG_TYPE = "application/x-sakutina-block";

export const isBlockType = (value: string): value is BlockType => (BLOCK_TYPES as readonly string[]).includes(value);

/** The side palette: click a block to drop it in the middle of the view, or drag it where it should go. */
export function Palette({ full, onAdd }: Readonly<{ full: boolean; onAdd: (type: BlockType) => void }>) {
  return (
    <div className="flex flex-row flex-wrap gap-1 rounded-xl border bg-card/95 p-1.5 shadow-sm backdrop-blur sm:w-44 sm:flex-col sm:p-2">
      <p className="hidden items-center gap-1.5 px-1.5 pt-0.5 pb-1 text-xs font-medium text-muted-foreground sm:flex">
        <Plus size={12} /> Add block
      </p>
      {BLOCK_TYPES.map((type) => {
        const meta = BLOCK_META[type];

        return (
          <button
            key={type}
            type="button"
            draggable={!full}
            disabled={full}
            title={
              full ? `An automation has ${LIMITS.nodes} blocks at most.` : `${meta.hint}. Click to add it, or drag it onto the canvas.`
            }
            aria-label={BLOCK_LABELS[type]}
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-1.5 text-left text-sm sm:min-h-9 sm:min-w-0 sm:justify-start outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
            onClick={() => onAdd(type)}
            onDragStart={(event) => {
              event.dataTransfer.setData(DRAG_TYPE, type);
              event.dataTransfer.effectAllowed = "move";
            }}
          >
            <IconTile icon={meta.icon} tint={meta.tint} size="sm" className="bg-muted" />
            <span className="hidden sm:inline">{BLOCK_LABELS[type]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The menu that opens where a link was dropped on empty space (or on a right click): the new block is created right there. */
export function AddMenu({
  at,
  title,
  full,
  onPick,
  onClose,
}: Readonly<{
  at: Readonly<{ x: number; y: number }>;
  title: string;
  full: boolean;
  onPick: (type: BlockType) => void;
  onClose: () => void;
}>) {
  return (
    <DropdownMenu open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: at.x, top: at.y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{full ? `${LIMITS.nodes} blocks at most` : title}</DropdownMenuLabel>
        {BLOCK_TYPES.map((type) => {
          const meta = BLOCK_META[type];
          const Icon = meta.icon;

          return (
            <DropdownMenuItem key={type} disabled={full} onSelect={() => onPick(type)}>
              <Icon /> {BLOCK_LABELS[type]}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
