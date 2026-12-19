import { describe, expect, test } from "bun:test";
import { parseDesign, type Layer } from "@sakutina/embed-design";

import {
  addLayer,
  alignLayers,
  boundsOf,
  canGroup,
  distributeLayers,
  dropLayers,
  groupLayers,
  guidesFor,
  layerRows,
  locate,
  rangeBetween,
  selectableId,
  snapResizePointer,
  ungroupLayers,
  withBox,
  worldBox,
  commit,
  copyLayers,
  duplicateLayers,
  insertVariable,
  moveLayers,
  moveLayerTo,
  newDesign,
  newLayer,
  pasteLayers,
  patchLayers,
  redo,
  replace,
  removeLayers,
  renameAssets,
  resizeBox,
  rotationFrom,
  snapMove,
  startHistory,
  stepLayers,
  undo,
} from "./model";

function withLayers(count: number) {
  let design = newDesign("test", 400, 200);

  for (let i = 0; i < count; i += 1) {
    design = addLayer(design, newLayer(design, "rect"));
  }

  return design;
}

describe("layers", () => {
  test("every new layer type is valid for the strict parser, with unique ids and names", () => {
    let design = newDesign("test");

    for (const type of ["rect", "text", "image", "progress"] as const) {
      design = addLayer(design, newLayer(design, type));
      design = addLayer(design, newLayer(design, type));
    }

    design = addLayer(design, newLayer(design, "gif", { asset: "a.gif", size: { w: 4000, h: 2000 } }));

    expect(parseDesign(design)).toEqual({ ok: true, design });
    expect(new Set(design.layers.map((layer) => layer.id)).size).toBe(design.layers.length);
    expect(design.layers.at(-1)).toMatchObject({ w: 260, h: 130 });
  });

  test("a new layer is centered and the 64-layer limit is respected", () => {
    const design = withLayers(1);

    expect(design.layers[0]).toMatchObject({ x: 120, y: 50 });
    expect(withLayers(70).layers).toHaveLength(64);
  });

  test("duplicate offsets copies, renames them and does not touch the originals", () => {
    const design = withLayers(2);
    const result = duplicateLayers(design, ["layer-1"]);

    expect(result.design.layers).toHaveLength(3);
    // The copy goes right above its original.
    expect(result.design.layers[1]).toMatchObject({ id: "layer-3", name: "Rectangle 1 copy", x: design.layers[0]!.x + 16 });
    expect(result.ids).toEqual(["layer-3"]);
  });

  test("moving skips locked layers, removing and reordering work", () => {
    let design = withLayers(3);

    design = patchLayers(design, ["layer-2"], (layer) => ({ ...layer, locked: true }));
    design = moveLayers(design, ["layer-1", "layer-2"], 10, 5);
    expect(design.layers.map((layer) => [layer.x, layer.y])).toEqual([
      [130, 55],
      [120, 50],
      [120, 50],
    ]);

    expect(removeLayers(design, ["layer-1"]).layers.map((layer) => layer.id)).toEqual(["layer-2", "layer-3"]);
    expect(moveLayerTo(design, "layer-1", 2).layers.map((layer) => layer.id)).toEqual(["layer-2", "layer-3", "layer-1"]);
    expect(stepLayers(design, ["layer-1"], "forward").layers.map((layer) => layer.id)).toEqual(["layer-2", "layer-1", "layer-3"]);
    expect(stepLayers(design, ["layer-3"], "back").layers.map((layer) => layer.id)).toEqual(["layer-3", "layer-1", "layer-2"]);
  });
});

describe("geometry", () => {
  const box = { x: 100, y: 50, w: 80, h: 40, rotation: 0 };

  test("dragging the east handle keeps the west edge", () => {
    expect(resizeBox(box, "e", { x: 230, y: 999 })).toEqual({ x: 100, y: 50, w: 130, h: 40, rotation: 0 });
  });

  test("dragging the north-west corner keeps the opposite corner, and never goes below the minimum", () => {
    expect(resizeBox(box, "nw", { x: 80, y: 30 })).toEqual({ x: 80, y: 30, w: 100, h: 60, rotation: 0 });
    expect(resizeBox(box, "w", { x: 500, y: 0 }).w).toBe(4);
  });

  test("keep-aspect scales a corner proportionally", () => {
    const result = resizeBox(box, "se", { x: 260, y: 100 }, { keepAspect: true });

    expect(result.w / result.h).toBeCloseTo(2);
    expect([result.x, result.y]).toEqual([100, 50]);
  });

  test("resizing a rotated box keeps the opposite corner fixed in the canvas", () => {
    const turned = { ...box, rotation: 90 };
    const before = boundsOf([turned])!;
    // Rotated by 90°, the box's local east is the canvas south: dragging the east handle to y=150 stretches the width to 120.
    const after = resizeBox(turned, "e", { x: 140, y: 150 });

    expect(after.w).toBeCloseTo(120);
    expect(boundsOf([after])!.y).toBeCloseTo(before.y);
  });

  test("the rotation knob gives degrees with optional step", () => {
    expect(rotationFrom(box, { x: 140, y: 0 })).toBe(0);
    expect(rotationFrom(box, { x: 400, y: 70 })).toBe(90);
    expect(rotationFrom(box, { x: 400, y: 80 }, 15)).toBe(90);
  });

  test("snapMove snaps to the canvas center, to other layers and to the grid", () => {
    const canvas = { width: 400, height: 200 };
    const centered = snapMove({ x: 158, y: 10, w: 80, h: 20 }, [], canvas, { threshold: 6, grid: null });

    expect(centered.dx).toBe(2);
    expect(centered.guides).toContainEqual({ axis: "x", at: 200, from: 0, to: 200 });

    const toLayer = snapMove({ x: 20, y: 103, w: 30, h: 30 }, [{ x: 0, y: 100, w: 50, h: 50 }], canvas, { threshold: 6, grid: null });

    expect(toLayer.dy).toBe(-3);

    const grid = snapMove({ x: 13, y: 61, w: 10, h: 10 }, [], canvas, { threshold: 0, grid: 8 });

    expect([grid.dx, grid.dy]).toEqual([3, 3]);
  });
});

describe("clipboard", () => {
  test("copied layers paste into another design with fresh ids; junk is ignored", () => {
    const source = withLayers(2);
    const target = withLayers(1);
    const result = pasteLayers(target, copyLayers(source, ["layer-1", "layer-2"]))!;

    expect(result.design.layers).toHaveLength(3);
    expect(new Set(result.design.layers.map((layer) => layer.id)).size).toBe(3);
    expect(pasteLayers(target, "hello")).toBeNull();
    expect(pasteLayers(target, JSON.stringify({ kind: "sakutina-embed-layers", layers: [{ type: "evil" }] }))).toBeNull();
  });
});

describe("text and history", () => {
  test("insertVariable replaces the selection and places the caret after the token", () => {
    expect(insertVariable("Hi NAME!", 3, 7, "member.displayName")).toEqual({ text: "Hi {{member.displayName}}!", caret: 25 });
  });

  test("history undoes, redoes, and coalesces rapid same-key changes", () => {
    let history = startHistory(0);

    history = commit(history, 1, "type", 1000);
    history = commit(history, 2, "type", 1200);
    history = commit(history, 3, "other", 1300);

    expect(history.past).toEqual([0, 2]);
    expect(undo(history).present).toBe(2);
    expect(undo(undo(history)).present).toBe(0);
    expect(redo(undo(history)).present).toBe(3);
    expect(commit(undo(history), 9, null, 2000).future).toEqual([]);
    expect(commit(history, 3)).toBe(history);
  });

  test("history keeps at most 100 steps", () => {
    let history = startHistory(0);

    for (let i = 1; i <= 150; i += 1) history = commit(history, i);

    expect(history.past).toHaveLength(100);
  });
});

test("layer type is preserved by patchLayers", () => {
  const design = withLayers(1);
  const patched = patchLayers(design, ["layer-1"], (layer): Layer => ({ ...layer, x: 1 }));

  expect(patched.layers[0]).toMatchObject({ type: "rect", x: 1 });
});

describe("align and replace", () => {
  test("one layer aligns to the canvas, several to their common bounds", () => {
    let design = newDesign("t", 400, 200);
    design = addLayer(design, { ...newLayer(design, "rect"), x: 10, y: 10, w: 40, h: 20 });
    design = addLayer(design, { ...newLayer(design, "rect"), x: 100, y: 80, w: 20, h: 20 });

    expect(alignLayers(design, ["layer-1"], "right").layers[0]).toMatchObject({ x: 360 });
    expect(alignLayers(design, ["layer-1", "layer-2"], "bottom").layers.map((layer) => layer.y + layer.h)).toEqual([100, 100]);
    expect(alignLayers(design, ["layer-1"], "center").layers[0]).toMatchObject({ x: 180 });
  });

  test("replace changes the present without adding an undo step", () => {
    const history = replace(commit(startHistory(0), 1), 5);

    expect(history.present).toBe(5);
    expect(history.past).toEqual([0]);
  });
});

test("renameAssets follows renamed media in the background, images and GIFs", () => {
  let design = newDesign("t");

  design = { ...design, background: { kind: "asset", asset: "bg.png" } };
  design = addLayer(design, newLayer(design, "image", { asset: "bg.png" }));
  design = addLayer(design, newLayer(design, "gif", { asset: "a.gif" }));

  const renamed = renameAssets(design, new Map([["bg.png", "bg-2.png"]]));

  expect(renamed.background).toEqual({ kind: "asset", asset: "bg-2.png" });
  expect(renamed.layers[0]).toMatchObject({ source: { asset: "bg-2.png" } });
  expect(renamed.layers[1]).toMatchObject({ asset: "a.gif" });
});

/** A canvas of 400×200 with rectangles at the given [x, y, w, h]. */
function rects(...boxes: ReadonlyArray<readonly [number, number, number, number]>) {
  let design = newDesign("t", 400, 200);

  for (const [x, y, w, h] of boxes) {
    design = addLayer(design, { ...newLayer(design, "rect"), x, y, w, h });
  }

  return design;
}

describe("groups", () => {
  test("grouping wraps the layers in a frame that fits them, without moving anything on the canvas", () => {
    const design = rects([10, 10, 40, 20], [100, 80, 20, 20], [300, 150, 10, 10]);
    const result = groupLayers(design, ["layer-1", "layer-2"])!;
    const group = locate(result.design, result.id)!.layer;

    expect(group).toMatchObject({ type: "group", name: "Group 1", x: 10, y: 10, w: 110, h: 90 });
    expect(result.design.layers.map((layer) => layer.id)).toEqual([result.id, "layer-3"]);
    expect(worldBox(result.design, "layer-2")).toMatchObject({ x: 100, y: 80 });
    expect(locate(result.design, "layer-2")!.layer).toMatchObject({ x: 90, y: 70 });
    expect(parseDesign(result.design).ok).toBe(true);
  });

  test("ungrouping brings the children back with their canvas position, also through a rotated group", () => {
    const design = rects([10, 10, 40, 20], [100, 80, 20, 20]);
    const grouped = groupLayers(design, ["layer-1", "layer-2"])!;
    const turned = patchLayers(grouped.design, [grouped.id], (layer) => ({ ...layer, rotation: 90 }));
    const before = worldBox(turned, "layer-2")!;
    const freed = ungroupLayers(turned, [grouped.id]);

    expect(freed.ids).toEqual(["layer-1", "layer-2"]);
    expect(freed.design.layers.map((layer) => layer.id)).toEqual(["layer-1", "layer-2"]);
    const after = freed.design.layers[1]!;

    expect(after.rotation).toBeCloseTo(90);
    expect(after.x + after.w / 2).toBeCloseTo(before.x + before.w / 2);
    expect(after.y + after.h / 2).toBeCloseTo(before.y + before.h / 2);
  });

  test("moving a group moves its children; locked layers inside stay; deleting the last child removes the group", () => {
    const design = rects([10, 10, 40, 20], [100, 80, 20, 20]);
    const grouped = groupLayers(design, ["layer-1", "layer-2"])!;
    const moved = moveLayers(grouped.design, [grouped.id], 5, 7);

    expect(worldBox(moved, "layer-1")).toMatchObject({ x: 15, y: 17 });

    const lockedChild = patchLayers(grouped.design, ["layer-1"], (layer) => ({ ...layer, locked: true }));

    expect(worldBox(moveLayers(lockedChild, ["layer-1"], 9, 9), "layer-1")).toMatchObject({ x: 10, y: 10 });
    expect(removeLayers(grouped.design, ["layer-1", "layer-2"]).layers).toHaveLength(0);
    expect(removeLayers(grouped.design, ["layer-1"]).layers[0]).toMatchObject({ type: "group", x: 100, y: 80, w: 20, h: 20 });
  });

  test("resizing a group scales its children with it", () => {
    const design = rects([0, 0, 40, 20], [60, 0, 40, 20]);
    const group = locate(groupLayers(design, ["layer-1", "layer-2"])!.design, "layer-3")!.layer;
    const scaled = withBox(group, { x: 0, y: 0, w: 200, h: 40, rotation: 0 });

    expect(scaled).toMatchObject({ w: 200, h: 40 });
    expect(scaled.type === "group" && scaled.children.map((child) => [child.x, child.w, child.h])).toEqual([
      [0, 80, 40],
      [120, 80, 40],
    ]);
  });

  test("nesting is capped, a group cannot move into itself, and moving between groups keeps the canvas position", () => {
    let design = rects([0, 0, 10, 10]);
    let id = "layer-1";

    for (let level = 0; level < 4; level += 1) {
      const next = groupLayers(design, [id]);

      expect(next).not.toBeNull();
      design = next!.design;
      id = next!.id;
    }

    expect(groupLayers(design, [id])).toBeNull();
    expect(parseDesign(design).ok).toBe(true);

    const flat = rects([0, 0, 10, 10], [200, 100, 10, 10]);
    const g = groupLayers(flat, ["layer-2"])!;
    const into = dropLayers(g.design, ["layer-1"], g.id, "inside");

    expect(locate(into, "layer-1")!.parent?.id).toBe(g.id);
    expect(worldBox(into, "layer-1")).toMatchObject({ x: 0, y: 0 });
    expect(dropLayers(into, [g.id], g.id, "inside")).toBe(into);
    expect(canGroup(flat, [])).toBe(false);
  });

  test("duplicating and pasting a group copies its children with fresh ids", () => {
    const design = rects([0, 0, 10, 10], [20, 0, 10, 10]);
    const grouped = groupLayers(design, ["layer-1", "layer-2"])!;
    const copy = duplicateLayers(grouped.design, [grouped.id]);
    const pasted = pasteLayers(grouped.design, copyLayers(grouped.design, [grouped.id]), { at: { x: 100, y: 100 } })!;

    expect(copy.design.layers).toHaveLength(2);
    expect(
      new Set([
        ...copy.design.layers.flatMap((layer) => (layer.type === "group" ? [layer.id, ...layer.children.map((c) => c.id)] : [layer.id])),
      ]).size,
    ).toBe(6);
    expect(parseDesign(copy.design).ok).toBe(true);
    expect(parseDesign(pasted.design).ok).toBe(true);
    expect(worldBox(pasted.design, pasted.ids[0]!)).toMatchObject({ x: 85, y: 95 });
  });

  test("clicking inside a group selects the group, until the editor enters it", () => {
    const grouped = groupLayers(rects([0, 0, 10, 10], [20, 0, 10, 10]), ["layer-1", "layer-2"])!;

    expect(selectableId(grouped.design, null, "layer-1")).toEqual({ id: grouped.id, scope: null });
    expect(selectableId(grouped.design, grouped.id, "layer-1")).toEqual({ id: "layer-1", scope: grouped.id });
    expect(selectableId(grouped.design, grouped.id, "layer-1").scope).toBe(grouped.id);
  });
});

describe("panel rows, order and drops", () => {
  test("rows list topmost first, hide collapsed children, and ranges follow the rows", () => {
    const grouped = groupLayers(rects([0, 0, 10, 10], [20, 0, 10, 10], [40, 0, 10, 10]), ["layer-1", "layer-2"])!;
    const rows = layerRows(grouped.design, new Set());

    expect(rows.map((row) => [row.layer.id, row.depth])).toEqual([
      ["layer-3", 0],
      [grouped.id, 0],
      ["layer-2", 1],
      ["layer-1", 1],
    ]);
    expect(layerRows(grouped.design, new Set([grouped.id]))).toHaveLength(2);
    expect(rangeBetween(rows, "layer-3", "layer-2")).toEqual(["layer-3", grouped.id, "layer-2"]);
  });

  test("dropping above or below a layer reorders, keeping the dragged layers' relative order", () => {
    const design = rects([0, 0, 10, 10], [0, 0, 10, 10], [0, 0, 10, 10], [0, 0, 10, 10]);
    const ids = (d: typeof design) => d.layers.map((layer) => layer.id);

    expect(ids(dropLayers(design, ["layer-1"], "layer-3", "above"))).toEqual(["layer-2", "layer-3", "layer-1", "layer-4"]);
    expect(ids(dropLayers(design, ["layer-4"], "layer-1", "below"))).toEqual(["layer-4", "layer-1", "layer-2", "layer-3"]);
    expect(ids(dropLayers(design, ["layer-1", "layer-2"], "layer-4", "above"))).toEqual(["layer-3", "layer-4", "layer-1", "layer-2"]);
  });
});

describe("distribute and decimals", () => {
  test("distribute evens the gaps between three layers and leaves the outer two", () => {
    const design = rects([0, 0, 20, 10], [30, 0, 20, 10], [200, 0, 20, 10]);
    const result = distributeLayers(design, ["layer-1", "layer-2", "layer-3"], "horizontal");

    expect(result.layers.map((layer) => layer.x)).toEqual([0, 100, 200]);
    expect(distributeLayers(design, ["layer-1", "layer-2"], "horizontal")).toBe(design);
  });

  test("decimal positions and sizes are kept, not rounded to whole pixels", () => {
    const design = rects([10, 10, 40, 20]);
    const moved = moveLayers(design, ["layer-1"], 1.1, 0.25);
    const resized = resizeBox({ x: 0, y: 0, w: 10, h: 10, rotation: 0 }, "e", { x: 11.1, y: 0 });

    expect(moved.layers[0]).toMatchObject({ x: 11.1, y: 10.25 });
    expect(resized.w).toBe(11.1);
    expect(parseDesign(moved).ok).toBe(true);
  });
});

describe("resize modifiers", () => {
  const box = { x: 100, y: 50, w: 80, h: 40, rotation: 0 };

  test("keeping the ratio also works from an edge handle, scaling the other side around the center", () => {
    const result = resizeBox(box, "e", { x: 260, y: 0 }, { keepAspect: true });

    expect([result.w, result.h]).toEqual([160, 80]);
    expect(result.x).toBe(100);
    expect(result.y).toBe(30);
  });

  test("from the center, both sides move by the same amount", () => {
    const result = resizeBox(box, "e", { x: 200, y: 0 }, { fromCenter: true });

    expect([result.x, result.w]).toEqual([80, 120]);
    expect(resizeBox(box, "se", { x: 200, y: 100 }, { fromCenter: true, keepAspect: true })).toMatchObject({ w: 120, h: 60, x: 80, y: 40 });
  });
});

describe("smart snapping", () => {
  const canvas = { width: 400, height: 200 };
  const other = { x: 200, y: 20, w: 50, h: 50 };
  const snap = { threshold: 6, grid: null } as const;

  test("a box near another layer's edge snaps to it and draws a guide spanning both", () => {
    expect(snapMove({ x: 154, y: 25, w: 40, h: 20 }, [other], canvas, snap)).toMatchObject({ dx: 6, dy: 0 });
    expect(snapMove({ x: 148, y: 25, w: 40, h: 20 }, [other], canvas, snap).dx).toBe(0);

    const result = snapMove({ x: 262, y: 92, w: 40, h: 20 }, [{ ...other, x: 300 }], canvas, snap);

    expect(result.dx).toBe(-2);
    expect(result.guides).toContainEqual({ axis: "x", at: 300, from: 20, to: 110 });
  });

  test("the distance to the nearest neighbour on each side is reported", () => {
    const { gaps } = guidesFor({ x: 100, y: 25, w: 40, h: 20 }, [other], canvas);

    expect(gaps).toEqual([{ axis: "x", from: 140, to: 200, at: 35, distance: 60 }]);
    expect(guidesFor({ x: 100, y: 120, w: 40, h: 20 }, [other], canvas).gaps).toEqual([]);
  });

  test("equal spacing: a box lands as far from its neighbour as that one is from the next", () => {
    const row = [
      { x: 0, y: 0, w: 20, h: 20 },
      { x: 40, y: 0, w: 20, h: 20 },
    ];

    expect(snapMove({ x: 83, y: 0, w: 20, h: 20 }, row, canvas, snap).dx).toBe(-3);
    // Centered between two boxes.
    const pair = [
      { x: 0, y: 0, w: 20, h: 20 },
      { x: 200, y: 0, w: 20, h: 20 },
    ];

    expect(snapMove({ x: 95, y: 0, w: 20, h: 20 }, pair, canvas, snap).dx).toBe(5);
  });

  test("a threshold of zero (a zoomed-out disabled snap) leaves the box alone, grid snaps only without an edge", () => {
    expect(snapMove({ x: 154, y: 25, w: 40, h: 20 }, [other], canvas, { threshold: 0, grid: null })).toMatchObject({ dx: 0, dy: 0 });
  });

  test("resizing snaps the dragged edge to the canvas and to other layers", () => {
    const box = { x: 100, y: 50, w: 80, h: 40 };

    expect(snapResizePointer(box, "e", { x: 197, y: 300 }, [other], canvas, snap)).toEqual({ x: 200, y: 300 });
    expect(snapResizePointer(box, "s", { x: 5, y: 98 }, [], canvas, snap)).toEqual({ x: 5, y: 100 });
    expect(snapResizePointer(box, "se", { x: 396, y: 197 }, [], canvas, snap)).toEqual({ x: 400, y: 200 });
  });
});
