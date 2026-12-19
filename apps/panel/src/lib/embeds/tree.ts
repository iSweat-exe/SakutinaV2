import {
  LIMITS,
  TEXT_LINE_HEIGHT,
  IDENTITY_FRAME,
  childFrame,
  countLayers,
  flattenLayers,
  parseDesign,
  placeBox,
  unplaceBox,
  type EmbedDesign,
  type Frame,
  type GroupLayer,
  type Layer,
} from "@sakutina/embed-design";
import { boundsOf, rotate, round, type Box, type Rect } from "./geometry";

/**
 * Operations on the layer tree: groups hold children in their own space (see `GroupLayer`), so every function here
 * converts between that space and the canvas where it matters. All of them are pure and keep references when nothing changes.
 */

export type Located = Readonly<{ layer: Layer; parent: GroupLayer | null; index: number; ancestors: readonly GroupLayer[] }>;

export function locate(design: EmbedDesign, id: string): Located | null {
  const search = (layers: readonly Layer[], ancestors: readonly GroupLayer[]): Located | null => {
    for (const [index, layer] of layers.entries()) {
      if (layer.id === id) {
        return { layer, parent: ancestors.at(-1) ?? null, index, ancestors };
      }

      if (layer.type === "group") {
        const found = search(layer.children, [...ancestors, layer]);

        if (found) {
          return found;
        }
      }
    }

    return null;
  };

  return search(design.layers, []);
}

export const allLayers = (design: EmbedDesign): readonly Layer[] => flattenLayers(design.layers);

export const findLayer = (design: EmbedDesign, id: string): Layer | null => locate(design, id)?.layer ?? null;

const frameOf = (ancestors: readonly GroupLayer[]): Frame =>
  ancestors.reduce<Frame>((frame, group) => childFrame(frame, group), IDENTITY_FRAME);

/** Where a layer's own box lives on the canvas (its parents' groups applied). */
export function worldBox(design: EmbedDesign, id: string): Box | null {
  const found = locate(design, id);

  return found ? placeBox(frameOf(found.ancestors), found.layer) : null;
}

/** Axis-aligned canvas bounds of a layer. */
export function worldBounds(design: EmbedDesign, id: string): Rect | null {
  const box = worldBox(design, id);

  return box ? boundsOf([box]) : null;
}

/** Frame (rotation and offset) that maps the inside of group `id` onto the canvas. */
export function innerFrame(design: EmbedDesign, id: string): Frame {
  const found = locate(design, id);

  return found && found.layer.type === "group" ? childFrame(frameOf(found.ancestors), found.layer) : IDENTITY_FRAME;
}

/** Ids of the groups around a layer, outermost first. */
export const ancestorIds = (design: EmbedDesign, id: string): readonly string[] =>
  locate(design, id)?.ancestors.map((group) => group.id) ?? [];

/** A layer cannot be edited when it, or a group around it, is locked. */
export function isLockedDeep(design: EmbedDesign, id: string): boolean {
  const found = locate(design, id);

  return found ? found.layer.locked || found.ancestors.some((group) => group.locked) : false;
}

/** Selected layers that are not inside another selected layer, in stack order. */
export function topLevelIds(design: EmbedDesign, ids: readonly string[]): readonly string[] {
  const wanted = new Set(ids);

  return allLayers(design)
    .filter((layer) => wanted.has(layer.id) && !ancestorIds(design, layer.id).some((id) => wanted.has(id)))
    .map((layer) => layer.id);
}

/**
 * What a click on layer `id` selects: inside group `scope` it is the child of that group holding the layer; elsewhere
 * the outermost group (or the layer itself). `scope` is cleared by the caller when the click lands outside it.
 */
export function selectableId(design: EmbedDesign, scope: string | null, id: string): Readonly<{ id: string; scope: string | null }> {
  const found = locate(design, id);

  if (!found) {
    return { id, scope };
  }

  const chain = [...found.ancestors.map((group) => group.id), id];

  if (scope) {
    const at = chain.indexOf(scope);

    if (at !== -1 && at < chain.length - 1) {
      return { id: chain[at + 1]!, scope };
    }
  }

  return { id: chain[0]!, scope: null };
}

/* ---- Rebuilding ---- */

const same = (a: readonly Layer[], b: readonly Layer[]) => a.length === b.length && a.every((layer, index) => layer === b[index]);

/**
 * Refits every group to its children (frame = bounds of the children, in the group's space) and drops empty groups.
 * World positions never change: only the frame and the children's coordinates are rewritten.
 */
export function normalize(design: EmbedDesign): EmbedDesign {
  const fix = (layers: readonly Layer[]): readonly Layer[] => {
    const next = layers.flatMap((layer): Layer[] => {
      if (layer.type !== "group") {
        return [layer];
      }

      const children = fix(layer.children);

      return children.length === 0 ? [] : [refit(same(children, layer.children) ? layer : { ...layer, children })];
    });

    return same(next, layers) ? layers : next;
  };
  const layers = fix(design.layers);

  return layers === design.layers ? design : { ...design, layers };
}

function refit(group: GroupLayer): GroupLayer {
  const bounds = boundsOf(group.children);

  if (!bounds) {
    return group;
  }

  const eps = 0.0005;

  if (Math.abs(bounds.x) < eps && Math.abs(bounds.y) < eps && Math.abs(bounds.w - group.w) < eps && Math.abs(bounds.h - group.h) < eps) {
    return group;
  }

  const w = Math.max(1, bounds.w);
  const h = Math.max(1, bounds.h);
  // New origin so the children stay where they are on the canvas, whatever the group's rotation.
  const [ox, oy] = rotate(bounds.x + w / 2 - group.w / 2, bounds.y + h / 2 - group.h / 2, group.rotation);

  return {
    ...group,
    x: round(group.x + group.w / 2 + ox - w / 2),
    y: round(group.y + group.h / 2 + oy - h / 2),
    w: round(w),
    h: round(h),
    children: group.children.map((child) => ({ ...child, x: round(child.x - bounds.x), y: round(child.y - bounds.y) })),
  };
}

/* ---- Patch, remove ---- */

/** Applies `change` to the layers with these ids, wherever they are; groups refit to their changed children. */
export function patchLayers(design: EmbedDesign, ids: readonly string[], change: (layer: Layer) => Layer): EmbedDesign {
  const wanted = new Set(ids);
  const patch = (layers: readonly Layer[]): readonly Layer[] => {
    const next = layers.map((layer) => {
      let current = layer;

      if (layer.type === "group") {
        const children = patch(layer.children);

        if (children !== layer.children) {
          current = { ...layer, children };
        }
      }

      return wanted.has(layer.id) ? change(current) : current;
    });

    return same(next, layers) ? layers : next;
  };
  const layers = patch(design.layers);

  return layers === design.layers ? design : normalize({ ...design, layers });
}

export function removeLayers(design: EmbedDesign, ids: readonly string[]): EmbedDesign {
  const gone = new Set(ids);
  const strip = (layers: readonly Layer[]): readonly Layer[] => {
    const next = layers
      .filter((layer) => !gone.has(layer.id))
      .map((layer) => {
        if (layer.type !== "group") {
          return layer;
        }

        const children = strip(layer.children);

        return children === layer.children ? layer : { ...layer, children };
      });

    return same(next, layers) && next.length === layers.length ? layers : next;
  };
  const layers = strip(design.layers);

  return layers === design.layers ? design : normalize({ ...design, layers });
}

/* ---- Ids and names ---- */

function freshId(used: Set<string>): string {
  for (let n = 1; ; n += 1) {
    if (!used.has(`layer-${n}`)) {
      used.add(`layer-${n}`);

      return `layer-${n}`;
    }
  }
}

export const usedIds = (design: EmbedDesign): Set<string> => new Set(allLayers(design).map((layer) => layer.id));

export function nextId(design: EmbedDesign): string {
  return freshId(usedIds(design));
}

export function nextName(design: EmbedDesign, label: string): string {
  const used = new Set(allLayers(design).map((layer) => layer.name));

  for (let n = 1; ; n += 1) {
    if (!used.has(`${label} ${n}`)) {
      return `${label} ${n}`;
    }
  }
}

/** A copy of layers (groups included) with fresh ids. */
function reId(layer: Layer, used: Set<string>, rename: boolean): Layer {
  const copy = { ...layer, id: freshId(used), name: rename ? `${layer.name} copy`.slice(0, LIMITS.maxLayerName) : layer.name };

  return copy.type === "group" ? { ...copy, children: copy.children.map((child) => reId(child, used, false)) } : copy;
}

export const canAddLayer = (design: EmbedDesign, extra = 1): boolean => countLayers(design.layers) + extra <= LIMITS.maxLayers;

export function addLayer(design: EmbedDesign, layer: Layer): EmbedDesign {
  return canAddLayer(design, countLayers([layer])) ? { ...design, layers: [...design.layers, layer] } : design;
}

/* ---- Insert, move ---- */

/** Group levels below a layer, itself included: 0 for a leaf. */
const height = (layer: Layer): number => (layer.type === "group" ? 1 + Math.max(0, ...layer.children.map(height)) : 0);

const depthOf = (design: EmbedDesign, parentId: string | null): number =>
  parentId ? (locate(design, parentId)?.ancestors.length ?? 0) + 1 : 0;

/** Inserts into the children of `parentId` (null: the root) at `index`, clamped. No refit: callers normalize. */
function insertRaw(design: EmbedDesign, parentId: string | null, index: number, layers: readonly Layer[]): EmbedDesign {
  const put = (list: readonly Layer[]): readonly Layer[] => {
    const at = Math.min(Math.max(index, 0), list.length);

    return [...list.slice(0, at), ...layers, ...list.slice(at)];
  };

  if (parentId === null) {
    return { ...design, layers: put(design.layers) };
  }

  const into = (list: readonly Layer[]): readonly Layer[] =>
    list.map((layer) =>
      layer.type !== "group"
        ? layer
        : layer.id === parentId
          ? { ...layer, children: put(layer.children) }
          : { ...layer, children: into(layer.children) },
    );

  return { ...design, layers: into(design.layers) };
}

/** Removes without pruning or refitting; groups that end up empty are cleaned by `normalize` later. */
function detachRaw(design: EmbedDesign, id: string): EmbedDesign {
  const cut = (layers: readonly Layer[]): readonly Layer[] =>
    layers
      .filter((layer) => layer.id !== id)
      .map((layer) => (layer.type === "group" ? { ...layer, children: cut(layer.children) } : layer));

  return { ...design, layers: cut(design.layers) };
}

/**
 * Moves a layer to `index` among the children of `parent` (null: the top level; 0 is the bottom), keeping its place on the
 * canvas even when the groups around it differ. Refuses to move a group into itself or beyond the nesting limit.
 */
export function moveLayer(design: EmbedDesign, id: string, parent: string | null, index: number): EmbedDesign {
  const found = locate(design, id);

  if (!found) {
    return design;
  }

  if (parent !== null) {
    const target = locate(design, parent);

    if (!target || target.layer.type !== "group" || parent === id || target.ancestors.some((group) => group.id === id)) {
      return design;
    }

    if (depthOf(design, parent) + height(found.layer) > LIMITS.maxGroupDepth) {
      return design;
    }
  }

  if ((found.parent?.id ?? null) === parent) {
    const siblings = found.parent ? found.parent.children : design.layers;
    const reordered = [...siblings];
    const [moved] = reordered.splice(found.index, 1);

    reordered.splice(Math.min(Math.max(index, 0), reordered.length), 0, moved!);

    if (reordered.every((layer, at) => layer === siblings[at])) {
      return design;
    }

    return parent === null ? { ...design, layers: reordered } : patchChildren(design, parent, reordered);
  }

  const world = placeBox(frameOf(found.ancestors), found.layer);
  const detached = detachRaw(design, id);
  const target = parent === null ? null : locate(detached, parent);
  const frame = target ? childFrame(frameOf(target.ancestors), target.layer as GroupLayer) : IDENTITY_FRAME;
  const placed = unplaceBox(frame, world);
  const local: Layer = { ...found.layer, x: round(placed.x), y: round(placed.y), rotation: round(placed.rotation) };

  return normalize(insertRaw(detached, parent, index, [local]));
}

function patchChildren(design: EmbedDesign, groupId: string, children: readonly Layer[]): EmbedDesign {
  return patchLayers(design, [groupId], (layer) => (layer.type === "group" ? { ...layer, children } : layer));
}

/** Moves a layer inside its own parent to `index` (0 is the bottom). */
export function moveLayerTo(design: EmbedDesign, id: string, index: number): EmbedDesign {
  const found = locate(design, id);

  return found ? moveLayer(design, id, found.parent?.id ?? null, index) : design;
}

export type DropPosition = "above" | "below" | "inside";

/** Drops layers next to (or into, for a group) the layer `targetId`, as the layers panel does; keeps their relative order. */
export function dropLayers(design: EmbedDesign, ids: readonly string[], targetId: string, where: DropPosition): EmbedDesign {
  const movers = topLevelIds(design, ids).filter((id) => id !== targetId);

  if (movers.length === 0 || !locate(design, targetId)) {
    return design;
  }

  // Dropping above puts the first one just over the target, so the topmost layer goes first; below, the other way round.
  const order = where === "below" ? movers : [...movers].reverse();
  let current = design;

  for (const id of order) {
    const target = locate(current, targetId);

    if (!target) {
      return design;
    }

    const parent = where === "inside" ? targetId : (target.parent?.id ?? null);
    const siblings =
      where === "inside" ? (target.layer.type === "group" ? target.layer.children : []) : (target.parent?.children ?? current.layers);
    const at = where === "inside" ? siblings.length : siblings.findIndex((layer) => layer.id === targetId) + (where === "above" ? 1 : 0);
    const mover = locate(current, id);
    // Same-parent reordering takes the layer out first, so an index after its old place shifts by one.
    const shift = mover && (mover.parent?.id ?? null) === parent && mover.index < at ? 1 : 0;

    current = moveLayer(current, id, parent, at - shift);
  }

  return current;
}

export function stepLayers(design: EmbedDesign, ids: readonly string[], direction: "forward" | "backward" | "front" | "back"): EmbedDesign {
  const wanted = new Set(ids);
  const step = (layers: readonly Layer[]): readonly Layer[] => {
    const inner = layers.map((layer) => {
      if (layer.type !== "group") {
        return layer;
      }

      const children = step(layer.children);

      return children === layer.children ? layer : { ...layer, children };
    });
    const selected = inner.filter((layer) => wanted.has(layer.id));

    if (selected.length === 0) {
      return same(inner, layers) ? layers : inner;
    }

    const rest = inner.filter((layer) => !wanted.has(layer.id));

    if (direction === "front") return [...rest, ...selected];
    if (direction === "back") return [...selected, ...rest];

    const next = [...inner];
    const indexes = selected.map((layer) => next.indexOf(layer));

    for (const index of direction === "forward" ? indexes.reverse() : indexes) {
      const target = direction === "forward" ? index + 1 : index - 1;

      if (target < 0 || target >= next.length || wanted.has(next[target]!.id)) {
        continue;
      }

      [next[index], next[target]] = [next[target]!, next[index]!];
    }

    return next;
  };
  const layers = step(design.layers);
  const unchanged = layers.length === design.layers.length && layers.every((layer, index) => layer === design.layers[index]);

  return unchanged ? design : { ...design, layers };
}

/* ---- Groups ---- */

export function canGroup(design: EmbedDesign, ids: readonly string[]): boolean {
  return groupLayers(design, ids) !== null;
}

/**
 * Wraps the selected layers in a new group placed where the first of them was. Layers from different groups are
 * brought to the same space without moving on the canvas. Returns null when there is nothing to group or a limit is hit.
 */
export function groupLayers(design: EmbedDesign, ids: readonly string[]): Readonly<{ design: EmbedDesign; id: string }> | null {
  const tops = topLevelIds(design, ids);
  const first = tops[0] ? locate(design, tops[0]) : null;

  if (!first || !canAddLayer(design)) {
    return null;
  }

  const parent = first.parent;
  const parentFrame = frameOf(first.ancestors);
  const members = tops.map((id) => {
    const located = locate(design, id)!;

    return { layer: located.layer, box: unplaceBox(parentFrame, placeBox(frameOf(located.ancestors), located.layer)) };
  });
  const depth = depthOf(design, parent?.id ?? null);

  if (depth + 1 + Math.max(...members.map((member) => height(member.layer))) > LIMITS.maxGroupDepth) {
    return null;
  }

  const bounds = boundsOf(members.map((member) => member.box))!;
  const id = nextId(design);
  const group: GroupLayer = {
    id,
    name: nextName(design, "Group"),
    type: "group",
    x: round(bounds.x),
    y: round(bounds.y),
    w: Math.max(1, round(bounds.w)),
    h: Math.max(1, round(bounds.h)),
    rotation: 0,
    visible: true,
    locked: false,
    children: members.map(({ layer, box }) => ({
      ...layer,
      x: round(box.x - bounds.x),
      y: round(box.y - bounds.y),
      rotation: round(box.rotation),
    })),
  };
  const at = (parent ? parent.children : design.layers).findIndex((layer) => layer.id === first.layer.id);
  let current = design;

  for (const top of tops) {
    current = detachRaw(current, top);
  }

  return { design: normalize(insertRaw(current, parent?.id ?? null, at, [group])), id };
}

/** Dissolves the selected groups; their children take the group's place in the stack, in the same position on the canvas. */
export function ungroupLayers(design: EmbedDesign, ids: readonly string[]): Readonly<{ design: EmbedDesign; ids: readonly string[] }> {
  const freed: string[] = [];
  const open = (layers: readonly Layer[]): readonly Layer[] =>
    layers.flatMap((layer): Layer[] => {
      if (layer.type !== "group") {
        return [layer];
      }

      const children = open(layer.children);

      if (!ids.includes(layer.id)) {
        return [children === layer.children ? layer : { ...layer, children }];
      }

      const frame = childFrame(IDENTITY_FRAME, layer);

      return children.map((child) => {
        freed.push(child.id);
        const placed = placeBox(frame, child);

        return {
          ...child,
          x: round(placed.x),
          y: round(placed.y),
          rotation: round(placed.rotation),
          visible: child.visible && layer.visible,
          locked: child.locked || layer.locked,
        };
      });
    });
  const layers = open(design.layers);

  return layers === design.layers || freed.length === 0 ? { design, ids: [] } : { design: normalize({ ...design, layers }), ids: freed };
}

/* ---- Scaling a group with its children ---- */

function scaleLayer(layer: Layer, sx: number, sy: number): Layer {
  const radius = Math.min(sx, sy);
  const base = {
    ...layer,
    x: round(layer.x * sx),
    y: round(layer.y * sy),
    w: Math.max(1, round(layer.w * sx)),
    h: Math.max(1, round(layer.h * sy)),
  };

  switch (base.type) {
    case "group":
      return { ...base, children: base.children.map((child) => scaleLayer(child, sx, sy)) };
    case "text": {
      const size = Math.min(LIMITS.maxFontSize, Math.max(1, round(base.size * sy)));

      return { ...base, size, h: round(size * TEXT_LINE_HEIGHT) };
    }
    case "rect":
    case "image":
    case "gif":
      return { ...base, radius: round(base.radius * radius) };
    case "progress":
      return {
        ...base,
        radius: round(base.radius * radius),
        trackRadius: round(base.trackRadius * radius),
        borderWidth: round(base.borderWidth * radius),
      };
  }
}

/** Gives a layer a new box. A group scales its children with it, so resizing a group resizes what is inside. */
export function withBox(layer: Layer, box: Box): Layer {
  if (layer.type !== "group") {
    return { ...layer, ...box };
  }

  const [sx, sy] = [box.w / layer.w, box.h / layer.h];

  return { ...layer, ...box, children: layer.children.map((child) => scaleLayer(child, sx, sy)) };
}

/* ---- Moving and aligning on the canvas ---- */

/** Moves layers by a canvas offset; layers that are locked (or inside a locked group) stay, children follow their group. */
export function moveLayers(design: EmbedDesign, ids: readonly string[], dx: number, dy: number): EmbedDesign {
  let current = design;

  for (const id of topLevelIds(design, ids)) {
    const found = locate(current, id);

    if (!found || isLockedDeep(current, id)) {
      continue;
    }

    const [lx, ly] = rotate(dx, dy, -frameOf(found.ancestors).rotation);

    current = patchLayers(current, [id], (layer) => ({ ...layer, x: round(layer.x + lx), y: round(layer.y + ly) }));
  }

  return current;
}

/** Applies a canvas shift to one layer, converting it to the layer's own space. */
function shiftLayer(design: EmbedDesign, id: string, dx: number, dy: number): EmbedDesign {
  return moveLayers(design, [id], dx, dy);
}

export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";

function movable(design: EmbedDesign, ids: readonly string[]) {
  return topLevelIds(design, ids)
    .filter((id) => !isLockedDeep(design, id))
    .flatMap((id) => {
      const bounds = worldBounds(design, id);

      return bounds ? [{ id, bounds }] : [];
    });
}

/** Aligns layers to their common bounds, or to the canvas when only one is selected. */
export function alignLayers(design: EmbedDesign, ids: readonly string[], mode: AlignMode): EmbedDesign {
  const items = movable(design, ids);
  const area =
    items.length === 1
      ? { x: 0, y: 0, w: design.width, h: design.height }
      : boundsOf(items.map((item) => ({ ...item.bounds, rotation: 0 })));

  if (!area) {
    return design;
  }

  let current = design;

  for (const { id, bounds } of items) {
    const shift = {
      left: [area.x - bounds.x, 0],
      center: [area.x + area.w / 2 - (bounds.x + bounds.w / 2), 0],
      right: [area.x + area.w - (bounds.x + bounds.w), 0],
      top: [0, area.y - bounds.y],
      middle: [0, area.y + area.h / 2 - (bounds.y + bounds.h / 2)],
      bottom: [0, area.y + area.h - (bounds.y + bounds.h)],
    }[mode];

    current = shiftLayer(current, id, shift[0]!, shift[1]!);
  }

  return current;
}

/** Spreads three or more layers so the gaps between them are equal; the outermost two stay. */
export function distributeLayers(design: EmbedDesign, ids: readonly string[], axis: "horizontal" | "vertical"): EmbedDesign {
  const items = movable(design, ids);

  if (items.length < 3) {
    return design;
  }

  const horizontal = axis === "horizontal";
  const start = (rect: Rect) => (horizontal ? rect.x : rect.y);
  const size = (rect: Rect) => (horizontal ? rect.w : rect.h);
  const sorted = [...items].sort((a, b) => start(a.bounds) + size(a.bounds) / 2 - (start(b.bounds) + size(b.bounds) / 2));
  const first = sorted[0]!.bounds;
  const last = sorted.at(-1)!.bounds;
  const gap = (start(last) + size(last) - start(first) - sorted.reduce((sum, item) => sum + size(item.bounds), 0)) / (sorted.length - 1);
  let cursor = start(first);
  let current = design;

  for (const { id, bounds } of sorted) {
    const delta = cursor - start(bounds);

    current = shiftLayer(current, id, horizontal ? delta : 0, horizontal ? 0 : delta);
    cursor += size(bounds) + gap;
  }

  return current;
}

/* ---- Copies, clipboard ---- */

/** Copies the top-level selected layers right above their originals, shifted so the copy is visible; returns the new ids. */
export function duplicateLayers(
  design: EmbedDesign,
  ids: readonly string[],
  offset = 16,
): Readonly<{ design: EmbedDesign; ids: readonly string[] }> {
  const used = usedIds(design);
  const created: string[] = [];
  let current = design;

  for (const id of topLevelIds(design, ids)) {
    const found = locate(current, id);

    if (!found || !canAddLayer(current, countLayers([found.layer]))) {
      break;
    }

    const copy = reId({ ...found.layer, x: round(found.layer.x + offset), y: round(found.layer.y + offset), locked: false }, used, true);

    current = insertRaw(current, found.parent?.id ?? null, found.index + 1, [copy]);
    created.push(copy.id);
  }

  return { design: normalize(current), ids: created };
}

const CLIPBOARD_TAG = "sakutina-embed-layers";

/** Serializes the top-level selection, each layer already placed on the canvas so it pastes the same anywhere. */
export function copyLayers(design: EmbedDesign, ids: readonly string[]): string {
  const layers = topLevelIds(design, ids).flatMap((id) => {
    const found = locate(design, id);

    return found ? [{ ...found.layer, ...placeBox(frameOf(found.ancestors), found.layer) }] : [];
  });

  return JSON.stringify({ kind: CLIPBOARD_TAG, layers });
}

function renumber(raw: unknown, counter: { n: number }): unknown {
  if (typeof raw !== "object" || raw === null) {
    return raw;
  }

  const layer = raw as { children?: unknown };
  const copy: Record<string, unknown> = { ...layer, id: `p${counter.n++}` };

  if (Array.isArray(layer.children)) {
    copy.children = layer.children.map((child: unknown) => renumber(child, counter));
  }

  return copy;
}

/**
 * Pastes copied layers (also from another design); anything that is not valid layer JSON is ignored. With `at` the pasted
 * layers are centered on that canvas point ("paste here"), otherwise they are shifted a little from where they were copied.
 */
export function pasteLayers(
  design: EmbedDesign,
  text: string,
  options: Readonly<{ at?: Readonly<{ x: number; y: number }> }> = {},
): Readonly<{ design: EmbedDesign; ids: readonly string[] }> | null {
  let payload: unknown;

  try {
    payload = JSON.parse(text);
  } catch {
    return null;
  }

  if (typeof payload !== "object" || payload === null || (payload as { kind?: unknown }).kind !== CLIPBOARD_TAG) {
    return null;
  }

  const raw = (payload as { layers?: unknown }).layers;
  const counter = { n: 0 };
  // The strict design parser validates the layers; pasted ids may clash, so they are renumbered on insertion.
  const checked = parseDesign({ ...design, layers: Array.isArray(raw) ? raw.map((layer: unknown) => renumber(layer, counter)) : null });

  if (!checked.ok || checked.design.layers.length === 0 || !canAddLayer(design, countLayers(checked.design.layers))) {
    return null;
  }

  const bounds = boundsOf(checked.design.layers)!;
  const [dx, dy] = options.at ? [options.at.x - (bounds.x + bounds.w / 2), options.at.y - (bounds.y + bounds.h / 2)] : [16, 16];
  const used = usedIds(design);
  const copies = checked.design.layers.map((layer) =>
    reId({ ...layer, x: round(layer.x + dx), y: round(layer.y + dy), locked: false }, used, false),
  );

  return { design: { ...design, layers: [...design.layers, ...copies] }, ids: copies.map((copy) => copy.id) };
}

/* ---- Layers panel rows ---- */

export type LayerRow = Readonly<{ layer: Layer; depth: number; parentId: string | null }>;

/** The panel's rows, topmost first; the children of a collapsed group are left out. */
export function layerRows(design: EmbedDesign, collapsed: ReadonlySet<string>): readonly LayerRow[] {
  const rows: LayerRow[] = [];
  const walk = (layers: readonly Layer[], depth: number, parentId: string | null) => {
    for (const layer of [...layers].reverse()) {
      rows.push({ layer, depth, parentId });

      if (layer.type === "group" && !collapsed.has(layer.id)) {
        walk(layer.children, depth + 1, layer.id);
      }
    }
  };

  walk(design.layers, 0, null);

  return rows;
}

/** Ids between two rows, both included (shift-click range selection). */
export function rangeBetween(rows: readonly LayerRow[], from: string, to: string): readonly string[] {
  const a = rows.findIndex((row) => row.layer.id === from);
  const b = rows.findIndex((row) => row.layer.id === to);

  if (a === -1 || b === -1) {
    return [to];
  }

  return rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((row) => row.layer.id);
}

/** Canvas bounds of every drawn layer that can attract a moving one: leaves not inside `excluded` (nor groups, whose edges their children already give). */
export function snapTargets(design: EmbedDesign, excluded: readonly string[]): readonly Rect[] {
  const skip = new Set(excluded);
  const out: Rect[] = [];
  const walk = (layers: readonly Layer[], frame: Frame) => {
    for (const layer of layers) {
      if (!layer.visible || skip.has(layer.id)) {
        continue;
      }

      if (layer.type === "group") {
        walk(layer.children, childFrame(frame, layer));
      } else {
        const bounds = boundsOf([placeBox(frame, layer)]);

        if (bounds) {
          out.push(bounds);
        }
      }
    }
  };

  walk(design.layers, IDENTITY_FRAME);

  return out;
}

/** Frame of the groups around layer `id`: maps the space its own box lives in onto the canvas. */
export function parentFrame(design: EmbedDesign, id: string): Frame {
  const found = locate(design, id);

  return found ? frameOf(found.ancestors) : IDENTITY_FRAME;
}
