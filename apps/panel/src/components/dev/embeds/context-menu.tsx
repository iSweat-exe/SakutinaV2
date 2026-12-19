"use client";

import {
  ArrowDown,
  ArrowUp,
  Clipboard,
  Copy,
  Eye,
  EyeOff,
  Group as GroupIcon,
  Lock,
  LockOpen,
  Pencil,
  Trash,
  Ungroup,
} from "runeicons-react";
import type { EmbedDesign } from "@sakutina/embed-design";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { alignLayers, canGroup, findLayer, patchLayers, stepLayers, type AlignMode } from "@/lib/embeds/model";
import type { ContextTarget } from "./canvas";

const ALIGN: ReadonlyArray<readonly [AlignMode, string]> = [
  ["left", "Left"],
  ["center", "Horizontal centers"],
  ["right", "Right"],
  ["top", "Top"],
  ["middle", "Vertical centers"],
  ["bottom", "Bottom"],
];

function Shortcut({ children }: Readonly<{ children: string }>) {
  return <kbd className="ml-auto pl-6 font-sans text-xs text-muted-foreground">{children}</kbd>;
}

/** Right-click menu on a layer (canvas or layers panel) or on the empty canvas. Keyboard, Escape and screen edges are Radix's. */
export function LayerContextMenu({
  design,
  selection,
  target,
  hasClipboard,
  onChange,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
  onCopy,
  onPaste,
  onRename,
  onSelectAll,
}: Readonly<{
  design: EmbedDesign;
  selection: readonly string[];
  target: ContextTarget;
  hasClipboard: boolean;
  onChange: (design: EmbedDesign) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onCopy: () => void;
  onPaste: (at?: { x: number; y: number } | null) => void;
  onRename: (id: string) => void;
  onSelectAll: () => void;
}>) {
  const layers = selection.flatMap((id) => {
    const found = findLayer(design, id);

    return found ? [found] : [];
  });
  const onLayer = target.layerId !== null && layers.length > 0;

  if (!onLayer) {
    return (
      <ContextMenuContent aria-label="Canvas actions">
        <ContextMenuItem disabled={!hasClipboard} onSelect={() => onPaste(target.point)}>
          <Clipboard /> Paste here
        </ContextMenuItem>
        <ContextMenuItem disabled={!hasClipboard} onSelect={() => onPaste(null)}>
          <Clipboard /> Paste <Shortcut>Ctrl+V</Shortcut>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={design.layers.length === 0} onSelect={onSelectAll}>
          Select all <Shortcut>Ctrl+A</Shortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    );
  }

  const allLocked = layers.every((layer) => layer.locked);
  const allHidden = layers.every((layer) => !layer.visible);
  const ids = layers.map((layer) => layer.id);
  const hasGroup = layers.some((layer) => layer.type === "group");
  const set = (change: { locked?: boolean; visible?: boolean }) => onChange(patchLayers(design, ids, (layer) => ({ ...layer, ...change })));

  return (
    <ContextMenuContent aria-label="Layer actions">
      <ContextMenuItem onSelect={onCopy}>
        <Copy /> Copy <Shortcut>Ctrl+C</Shortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!hasClipboard} onSelect={() => onPaste(target.point)}>
        <Clipboard /> Paste here
      </ContextMenuItem>
      <ContextMenuItem onSelect={onDuplicate}>
        <Copy /> Duplicate <Shortcut>Ctrl+D</Shortcut>
      </ContextMenuItem>
      <ContextMenuItem variant="destructive" onSelect={onDelete}>
        <Trash /> Delete <Shortcut>Del</Shortcut>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={!canGroup(design, selection)} onSelect={onGroup}>
        <GroupIcon /> Group <Shortcut>Ctrl+Alt+G</Shortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!hasGroup} onSelect={onUngroup}>
        <Ungroup /> Ungroup <Shortcut>Ctrl+Alt+Shift+G</Shortcut>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => onChange(stepLayers(design, ids, "front"))}>
        <ArrowUp /> Bring to front <Shortcut>Ctrl+Shift+]</Shortcut>
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => onChange(stepLayers(design, ids, "forward"))}>
        <ArrowUp /> Bring forward <Shortcut>Ctrl+]</Shortcut>
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => onChange(stepLayers(design, ids, "backward"))}>
        <ArrowDown /> Send backward <Shortcut>Ctrl+[</Shortcut>
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => onChange(stepLayers(design, ids, "back"))}>
        <ArrowDown /> Send to back <Shortcut>Ctrl+Shift+[</Shortcut>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => set({ locked: !allLocked })}>
        {allLocked ? <LockOpen /> : <Lock />} {allLocked ? "Unlock" : "Lock"}
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => set({ visible: allHidden })}>
        {allHidden ? <Eye /> : <EyeOff />} {allHidden ? "Show" : "Hide"}
      </ContextMenuItem>
      <ContextMenuItem disabled={layers.length !== 1} onSelect={() => onRename(ids[0]!)}>
        <Pencil /> Rename
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuSub>
        <ContextMenuSubTrigger>Align {layers.length === 1 ? "to canvas" : "layers"}</ContextMenuSubTrigger>
        <ContextMenuSubContent>
          {ALIGN.map(([mode, label]) => (
            <ContextMenuItem key={mode} onSelect={() => onChange(alignLayers(design, ids, mode))}>
              {label}
            </ContextMenuItem>
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>
    </ContextMenuContent>
  );
}
