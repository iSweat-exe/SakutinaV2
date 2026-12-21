"use client";

import { Modal } from "@/v2";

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
      ["Shift + handle", "Keep the ratio"],
      ["Ctrl (Cmd) + handle", "Snapping off for this resize"],
      ["Alt + handle", "Resize from the center"],
      ["Shift + rotation knob", "Rotate in 15° steps"],
    ],
  },
  {
    title: "Moving and snapping",
    rows: [
      ["Drag", "Snaps to the canvas, other layers' edges and centers, and equal spacing"],
      ["Ctrl (Cmd) while dragging", "Snapping off for this move or resize (or use the Guides switch)"],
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
      ["Double-click a layer name · F2", "Rename"],
      ["Ctrl+S", "Save"],
    ],
  },
];

export function ShortcutsModal({ open, onClose }: Readonly<{ open: boolean; onClose: () => void }>) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Keyboard shortcuts"
      description="Ctrl is Cmd on a Mac. Ctrl+G is left to the browser, so grouping uses Ctrl+Alt+G."
    >
      <div className="keys">
        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h3 className="sech">
              <span>{section.title}</span>
            </h3>
            <dl>
              {section.rows.map(([keys, what]) => (
                <div key={keys}>
                  <dt>
                    <kbd>{keys}</kbd>
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
