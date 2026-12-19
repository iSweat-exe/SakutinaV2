type BoxLike = Readonly<{ x: number; y: number; w: number; h: number; rotation: number }>;

/** Maps a group's local space to its parent's: `parent = R(rotation) · p + (tx, ty)`. Frames compose by `childFrame`. */
export type Frame = Readonly<{ rotation: number; tx: number; ty: number }>;

export const IDENTITY_FRAME: Frame = { rotation: 0, tx: 0, ty: 0 };

export const turn = (x: number, y: number, degrees: number): [number, number] => {
  const radians = (degrees * Math.PI) / 180;

  return [x * Math.cos(radians) - y * Math.sin(radians), x * Math.sin(radians) + y * Math.cos(radians)];
};

/** The frame of a group's children inside `parent`: they are relative to the group's corner and turn around its center. */
export function childFrame(parent: Frame, group: BoxLike): Frame {
  const [cx, cy] = [group.x + group.w / 2, group.y + group.h / 2];
  const [rx, ry] = turn(group.x - cx, group.y - cy, group.rotation);
  const [wx, wy] = turn(rx + cx, ry + cy, parent.rotation);

  return { rotation: parent.rotation + group.rotation, tx: wx + parent.tx, ty: wy + parent.ty };
}

const isIdentity = (frame: Frame): boolean => frame.rotation === 0 && frame.tx === 0 && frame.ty === 0;

/** A layer's box expressed outside the groups that `frame` stands for. */
export function placeBox<T extends BoxLike>(frame: Frame, layer: T): T {
  if (isIdentity(frame)) {
    return layer;
  }

  const [ox, oy] = turn(layer.x + layer.w / 2, layer.y + layer.h / 2, frame.rotation);
  const [cx, cy] = [ox + frame.tx, oy + frame.ty];

  return { ...layer, x: cx - layer.w / 2, y: cy - layer.h / 2, rotation: layer.rotation + frame.rotation };
}

/** Inverse of `placeBox`: a box given outside the groups, expressed inside them. */
export function unplaceBox<T extends BoxLike>(frame: Frame, box: T): T {
  if (isIdentity(frame)) {
    return box;
  }

  const [cx, cy] = turn(box.x + box.w / 2 - frame.tx, box.y + box.h / 2 - frame.ty, -frame.rotation);

  return { ...box, x: cx - box.w / 2, y: cy - box.h / 2, rotation: box.rotation - frame.rotation };
}
