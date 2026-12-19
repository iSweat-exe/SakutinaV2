"use client";

import { useState } from "react";
import { Eye, EyeOff, Film, Image as ImageIcon, FileText, Lock, LockOpen, SlidersHorizontal, SquareStop } from "runeicons-react";
import type { EmbedDesign, Layer, LayerType } from "@sakutina/embed-design";
import { Input } from "@/components/ui/input";
import { moveLayerTo, patchLayers } from "@/lib/embeds/model";
import { cn } from "@/lib/utils";

const ICONS: Record<LayerType, typeof Eye> = { rect: SquareStop, text: FileText, image: ImageIcon, gif: Film, progress: SlidersHorizontal };

/** The stack of layers, topmost first: select, rename (double-click), show/hide, lock, and drag to reorder. */
export function LayersPanel({
  design,
  selection,
  onSelect,
  onChange,
}: Readonly<{
  design: EmbedDesign;
  selection: readonly string[];
  onSelect: (ids: readonly string[]) => void;
  onChange: (design: EmbedDesign, key?: string) => void;
}>) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const rows = [...design.layers].reverse();

  const patch = (layer: Layer, change: Partial<Pick<Layer, "visible" | "locked" | "name">>) =>
    onChange(patchLayers(design, [layer.id], (current) => ({ ...current, ...change })));

  if (rows.length === 0) {
    return (
      <p className="p-4 text-sm text-muted-foreground">
        No layers yet. Use the toolbar to add a rectangle, text, picture, GIF or progress bar.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-0.5 p-2" aria-label="Layers">
      {rows.map((layer) => {
        const Icon = ICONS[layer.type];
        const active = selection.includes(layer.id);

        return (
          <li
            key={layer.id}
            draggable={renaming !== layer.id}
            data-testid="layer-row"
            className={cn(
              "group flex min-h-11 items-center gap-1 rounded-md border border-transparent pr-1 pl-2 text-sm",
              active ? "bg-accent" : "hover:bg-accent/50",
              over === layer.id && dragging !== layer.id && "border-primary",
              !layer.visible && "opacity-55",
            )}
            onDragStart={(event) => {
              setDragging(layer.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(layer.id);
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            onDrop={() => {
              if (dragging && dragging !== layer.id) {
                onChange(
                  moveLayerTo(
                    design,
                    dragging,
                    design.layers.findIndex((candidate) => candidate.id === layer.id),
                  ),
                );
              }

              setDragging(null);
              setOver(null);
            }}
          >
            <button
              type="button"
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={(event) =>
                onSelect(
                  event.shiftKey || event.ctrlKey || event.metaKey
                    ? active
                      ? selection.filter((id) => id !== layer.id)
                      : [...selection, layer.id]
                    : [layer.id],
                )
              }
              onDoubleClick={() => setRenaming(layer.id)}
            >
              <span className="shrink-0 text-muted-foreground">
                <Icon size={16} />
              </span>
              {renaming === layer.id ? (
                <Input
                  autoFocus
                  defaultValue={layer.name}
                  maxLength={60}
                  aria-label="Layer name"
                  className="h-8"
                  onClick={(event) => event.stopPropagation()}
                  onBlur={(event) => {
                    const name = event.target.value.trim();

                    if (name && name !== layer.name) {
                      patch(layer, { name });
                    }

                    setRenaming(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === "Escape") {
                      event.currentTarget.blur();
                    }
                  }}
                />
              ) : (
                <span className="truncate">{layer.name}</span>
              )}
            </button>
            <button
              type="button"
              aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
              className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground"
              onClick={() => patch(layer, { visible: !layer.visible })}
            >
              {layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
            <button
              type="button"
              aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
              className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground"
              onClick={() => patch(layer, { locked: !layer.locked })}
            >
              {layer.locked ? <Lock size={16} /> : <LockOpen size={16} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
