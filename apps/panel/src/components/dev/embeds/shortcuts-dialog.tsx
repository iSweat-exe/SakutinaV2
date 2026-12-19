"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const SECTIONS: ReadonlyArray<Readonly<{ title: string; rows: ReadonlyArray<readonly [string, string]> }>> = [
  {
    title: "Selection",
    rows: [
      ["Click · Shift/Ctrl+click", "Select · add to or remove from the selection"],
      ["Double-click a group", "Edit what is inside it"],
      ["Esc", "Leave the group, then clear the selection"],
      ["Ctrl+A", "Select every layer of the current level"],
    ],
  },
  {
    title: "Groups and order",
    rows: [
      ["Ctrl+Alt+G", "Group the selection"],
      ["Ctrl+Alt+Shift+G", "Ungroup"],
      ["Ctrl+] · Ctrl+[", "Bring forward · send backward"],
      ["Ctrl+Shift+] · Ctrl+Shift+[", "Bring to front · send to back"],
    ],
  },
  {
    title: "Resizing",
    rows: [
      ["Ctrl (Cmd) + handle", "Keep the ratio"],
      ["Shift + handle", "Keep the ratio (same as Ctrl)"],
      ["Alt + handle", "Resize from the center"],
      ["Shift + rotation knob", "Rotate in 15° steps"],
    ],
  },
  {
    title: "Moving and snapping",
    rows: [
      ["Drag", "Snaps to the canvas, other layers' edges and centers, and equal spacing (pink guides show distances)"],
      ["Ctrl (Cmd) while dragging", "Snapping off for this move (or use the Snap switch)"],
      ["Alt while dragging", "No grid snapping"],
      ["Arrows · Shift+arrows · Alt+arrows", "Nudge by 1 · 10 · 0.1 px"],
      ["Space + drag · Ctrl + scroll", "Pan · zoom"],
    ],
  },
  {
    title: "Edit",
    rows: [
      ["Ctrl+C · Ctrl+V · Ctrl+D", "Copy · paste · duplicate"],
      ["Ctrl+Z · Ctrl+Shift+Z", "Undo · redo"],
      ["Del", "Delete"],
      ["Right-click", "Context menu (layer or canvas, “Paste here”)"],
      ["Double-click a layer name · F2", "Rename"],
      ["Ctrl+S", "Save"],
    ],
  },
];

export function ShortcutsDialog({ open, onOpenChange }: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void }>) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Ctrl is Cmd on a Mac. Ctrl+G is left to the browser, so grouping uses Ctrl+Alt+G.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{section.title}</h3>
              <dl className="grid grid-cols-[minmax(0,12rem)_1fr] gap-x-3 gap-y-1.5 text-sm">
                {section.rows.map(([keys, what]) => (
                  <div key={keys} className="contents">
                    <dt>
                      <kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-xs">{keys}</kbd>
                    </dt>
                    <dd className="text-muted-foreground">{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
