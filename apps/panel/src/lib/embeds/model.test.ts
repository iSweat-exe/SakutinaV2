import { describe, expect, test } from "bun:test";
import { parseDesign, type Layer } from "@sakutina/embed-design";

import {
  addLayer,
  alignLayers,
  boundsOf,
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
    expect(result.design.layers[2]).toMatchObject({ id: "layer-3", name: "Rectangle 1 copy", x: design.layers[0]!.x + 16 });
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
    expect(centered.guides.x).toEqual([200]);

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
