"use client";

import { useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Film,
  FileText,
  Folder,
  Image as ImageIcon,
  Lock,
  LockOpen,
  SlidersHorizontal,
  SquareStop,
} from "runeicons-react";
import type { EmbedDesign, Layer, LayerType } from "@sakutina/embed-design";
import { Input } from "@/components/ui/input";
import { ancestorIds, dropLayers, layerRows, patchLayers, rangeBetween, type DropPosition } from "@/lib/embeds/model";
import { cn } from "@/lib/utils";
import type { ContextTarget } from "./canvas";

const ICONS: Record<LayerType, typeof Eye> = {
  rect: SquareStop,
  text: FileText,
  image: ImageIcon,
  gif: Film,
  progress: SlidersHorizontal,
  group: Folder,
};

const INDENT = 14;

/**
 * Slides rows from where they were to where they are now when the order changes (FLIP), so a reorder or a drop reads as
 * movement instead of a jump. Skipped when the user asks for reduced motion.
 */
function useFlip(list: React.RefObject<HTMLUListElement | null>, key: string) {
  const previous = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const element = list.current;

    if (!element) {
      return;
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, number>();

    element.querySelectorAll<HTMLElement>("[data-row-id]").forEach((row) => {
      const id = row.dataset.rowId!;
      const top = row.offsetTop;
      const before = previous.current.get(id);

      next.set(id, top);

      if (!reduced && before !== undefined && Math.abs(before - top) > 1 && typeof row.animate === "function") {
        row.animate([{ transform: `translateY(${before - top}px)` }, { transform: "translateY(0)" }], {
          duration: 200,
          easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
        });
      }
    });
    previous.current = next;
  }, [list, key]);
}

/**
 * The stack of layers, topmost first, groups as folders: select (Shift for a range, Ctrl/Cmd to toggle), rename
 * (double-click), show/hide, lock, and drag to reorder or into a group.
 */
export function LayersPanel({
  design,
  selection,
  renaming,
  onRename,
  onSelect,
  onChange,
  onContextTarget,
}: Readonly<{
  design: EmbedDesign;
  selection: readonly string[];
  renaming: string | null;
  onRename: (id: string | null) => void;
  onSelect: (ids: readonly string[], scope?: string | null) => void;
  onChange: (design: EmbedDesign, key?: string) => void;
  onContextTarget: (target: ContextTarget) => void;
}>) {
  const list = useRef<HTMLUListElement>(null);
  const anchor = useRef<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const setRenaming = onRename;
  const [dragIds, setDragIds] = useState<readonly string[]>([]);
  const [over, setOver] = useState<{ id: string; where: DropPosition } | null>(null);
  const rows = layerRows(design, collapsed);
  const key = rows.map((row) => `${row.layer.id}:${row.depth}`).join("|");

  useFlip(list, key);

  const patch = (layer: Layer, change: Partial<Pick<Layer, "visible" | "locked" | "name">>) =>
    onChange(patchLayers(design, [layer.id], (current) => ({ ...current, ...change })));

  if (rows.length === 0) {
    return (
      <p className="p-4 text-sm text-muted-foreground">
        No layers yet. Use the toolbar to add a rectangle, text, picture, GIF or progress bar.
      </p>
    );
  }

  const hidden = new Map<string, boolean>();
  const locked = new Map<string, boolean>();

  function choose(event: MouseEvent, layer: Layer, parentId: string | null) {
    const additive = event.ctrlKey || event.metaKey;

    if (event.shiftKey && anchor.current) {
      onSelect(rangeBetween(rows, anchor.current, layer.id), parentId);

      return;
    }

    anchor.current = layer.id;
    onSelect(
      additive ? (selection.includes(layer.id) ? selection.filter((id) => id !== layer.id) : [...selection, layer.id]) : [layer.id],
      parentId,
    );
  }

  function dropPosition(event: DragEvent<HTMLElement>, layer: Layer): DropPosition {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - rect.top) / rect.height;

    if (layer.type === "group") {
      return ratio < 0.25 ? "above" : ratio > 0.75 ? "below" : "inside";
    }

    return ratio < 0.5 ? "above" : "below";
  }

  /** A layer cannot be dropped on itself or inside what it contains. */
  const validDrop = (layerId: string) =>
    dragIds.length > 0 && !dragIds.includes(layerId) && !ancestorIds(design, layerId).some((id) => dragIds.includes(id));

  return (
    <ul ref={list} className="relative flex flex-col gap-0.5 p-2" aria-label="Layers" data-testid="layer-list">
      {rows.map(({ layer, depth, parentId }) => {
        const Icon = ICONS[layer.type];
        const active = selection.includes(layer.id);
        const dim = !layer.visible || (parentId ? hidden.get(parentId) : false);
        const lockedByGroup = parentId ? locked.get(parentId) : false;

        hidden.set(layer.id, dim ?? false);
        locked.set(layer.id, layer.locked || (lockedByGroup ?? false));

        const target = over?.id === layer.id && validDrop(layer.id) ? over.where : null;

        return (
          <li
            key={layer.id}
            data-row-id={layer.id}
            data-testid="layer-row"
            data-selected={active}
            data-drop={target ?? undefined}
            draggable={renaming !== layer.id}
            className={cn(
              "group relative flex min-h-11 items-center gap-1 rounded-md border border-transparent pr-1 text-sm transition-colors duration-150 motion-reduce:transition-none",
              active ? "bg-accent" : "hover:bg-accent/50",
              dim && "opacity-55",
              dragIds.includes(layer.id) && "opacity-40",
              target === "inside" && "border-primary bg-primary/10",
              target === "above" &&
                "before:absolute before:inset-x-1 before:-top-[3px] before:h-[3px] before:rounded-full before:bg-primary",
              target === "below" && "after:absolute after:inset-x-1 after:-bottom-[3px] after:h-[3px] after:rounded-full after:bg-primary",
            )}
            style={{ paddingLeft: 8 + depth * INDENT }}
            onContextMenu={() => {
              if (!active) {
                onSelect([layer.id], parentId);
              }

              onContextTarget({ layerId: layer.id, point: null });
            }}
            onDragStart={(event) => {
              setDragIds(active ? selection : [layer.id]);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", layer.id);
            }}
            onDragOver={(event) => {
              if (!validDrop(layer.id)) {
                return;
              }

              event.preventDefault();
              const where = dropPosition(event, layer);

              if (over?.id !== layer.id || over.where !== where) {
                setOver({ id: layer.id, where });
              }
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setOver((current) => (current?.id === layer.id ? null : current));
              }
            }}
            onDragEnd={() => {
              setDragIds([]);
              setOver(null);
            }}
            onDrop={(event) => {
              event.preventDefault();

              if (over && validDrop(layer.id)) {
                onChange(dropLayers(design, dragIds, layer.id, over.where));

                if (over.where === "inside") {
                  setCollapsed((current) => new Set([...current].filter((id) => id !== layer.id)));
                }
              }

              setDragIds([]);
              setOver(null);
            }}
          >
            {layer.type === "group" ? (
              <button
                type="button"
                aria-label={collapsed.has(layer.id) ? `Expand ${layer.name}` : `Collapse ${layer.name}`}
                aria-expanded={!collapsed.has(layer.id)}
                className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background"
                onClick={() =>
                  setCollapsed((current) => {
                    const next = new Set(current);

                    if (!next.delete(layer.id)) next.add(layer.id);

                    return next;
                  })
                }
              >
                {collapsed.has(layer.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
              </button>
            ) : (
              <span className="size-6 shrink-0" aria-hidden />
            )}
            <button
              type="button"
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={(event) => choose(event, layer, parentId)}
              onDoubleClick={() => setRenaming(layer.id)}
              onKeyDown={(event) => {
                const at = rows.findIndex((row) => row.layer.id === layer.id);
                const neighbour = rows[at + (event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0)];

                if (event.key === "F2") {
                  event.preventDefault();
                  setRenaming(layer.id);
                } else if (neighbour && neighbour.layer.id !== layer.id) {
                  event.preventDefault();
                  onSelect([neighbour.layer.id], neighbour.parentId);
                  list.current?.querySelector<HTMLElement>(`[data-row-id="${neighbour.layer.id}"] button[data-main]`)?.focus();
                }
              }}
              data-main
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

                    if (name && name !== layer.name && event.target.dataset.cancel !== "1") {
                      patch(layer, { name });
                    }

                    setRenaming(null);
                  }}
                  onKeyDown={(event) => {
                    event.stopPropagation();

                    if (event.key === "Escape") {
                      event.currentTarget.dataset.cancel = "1";
                    }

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
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground",
                lockedByGroup && !layer.locked && "opacity-60",
              )}
              onClick={() => patch(layer, { locked: !layer.locked })}
            >
              {layer.locked || lockedByGroup ? <Lock size={16} /> : <LockOpen size={16} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
