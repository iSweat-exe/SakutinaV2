import {
  AmbientLight,
  CanvasTexture,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** Local face normals and the value written on each (opposite faces add up to 7), in the order of a box's material slots. */
const FACES: readonly (readonly [Vector3, number])[] = [
  [new Vector3(1, 0, 0), 3],
  [new Vector3(-1, 0, 0), 4],
  [new Vector3(0, 1, 0), 1],
  [new Vector3(0, -1, 0), 6],
  [new Vector3(0, 0, 1), 2],
  [new Vector3(0, 0, -1), 5],
];

const PIPS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
const INK = "#170b38";
const SIZE = 1;
/** Length of the scripted throw. The server rolls for 3.3 s: the dice come to rest just before the result shows. */
export const THROW_MS = 2_900;

function faceTexture(value: number): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const paper = ctx.createLinearGradient(0, 0, 256, 256);

  paper.addColorStop(0, "#fffdf5");
  paper.addColorStop(1, "#e9dfc6");
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 256, 256);
  ctx.lineWidth = 22;
  ctx.strokeStyle = INK;
  ctx.strokeRect(0, 0, 256, 256);

  for (const cell of PIPS[value]!) {
    const x = 66 + (cell % 3) * 62;
    const y = 66 + Math.floor(cell / 3) * 62;

    ctx.beginPath();
    ctx.arc(x, y, 21, 0, Math.PI * 2);
    ctx.fillStyle = value === 1 || value === 4 ? "#e5214b" : INK;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - 5, y - 6, 7, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,.28)";
    ctx.fill();
  }

  const texture = new CanvasTexture(canvas);

  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;

  return texture;
}

/** A small deterministic generator: every player of a round sees the dice fall the same way. */
function seeded(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0 || 1;

  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;

    return state / 2 ** 32;
  };
}

const ease = (u: number): number => 1 - (1 - u) ** 3;

type Throw = Readonly<{ target: Quaternion; axis: Vector3; turns: number; rest: Vector3; start: Vector3; delay: number }>;

/** The orientation that leaves `value` on top, with a free quarter-turn about the vertical. */
function landing(value: number, yaw: number): Quaternion {
  const local = FACES.find(([, face]) => face === value)![0];
  const up = new Quaternion().setFromUnitVectors(local, new Vector3(0, 1, 0));

  return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(up);
}

export type DiceScene = Readonly<{
  /** Plays a throw that ends on `values`; `elapsed` joins one already under way. */
  roll: (values: readonly [number, number], round: number, elapsed?: number) => void;
  /** Dice at rest on `values`, no animation. */
  rest: (values: readonly [number, number], round: number) => void;
  resize: (pixelRatio: number) => void;
  dispose: () => void;
}>;

export function createDiceScene(canvas: HTMLCanvasElement, pixelRatio: number): DiceScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });

  renderer.setClearColor(new Color(0), 0);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(340, 300, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 340 / 300, 0.1, 50);

  camera.position.set(0, 6.4, 6.6);
  camera.lookAt(0, 0.2, 0);
  scene.add(new AmbientLight(0xffffff, 1.35));

  const sun = new DirectionalLight(0xffffff, 2.2);

  sun.position.set(-3.5, 8, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -5;
  sun.shadow.camera.right = sun.shadow.camera.top = 5;
  sun.shadow.radius = 5;
  scene.add(sun);

  const floor = new Mesh(new PlaneGeometry(14, 14), new ShadowMaterial({ opacity: 0.38 }));

  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const textures = [1, 2, 3, 4, 5, 6].map(faceTexture);
  const materials = FACES.map(([, value]) => new MeshStandardMaterial({ map: textures[value - 1]!, roughness: 0.42, metalness: 0 }));
  const geometry = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 5, 0.14);
  const dice = [0, 1].map(() => {
    const mesh = new Mesh(geometry, materials);

    mesh.castShadow = true;
    scene.add(mesh);

    return mesh;
  });

  let plan: readonly Throw[] = [];
  let startedAt = 0;
  let frame = 0;
  let disposed = false;

  const render = () => renderer.render(scene, camera);

  const plan2 = (values: readonly [number, number], round: number): readonly Throw[] => {
    const random = seeded(round + 7);

    return values.map((value, index) => {
      const yaw = (Math.floor(random() * 4) * Math.PI) / 2 + (random() - 0.5) * 0.7;

      return {
        target: landing(value, yaw),
        axis: new Vector3(random() - 0.5, random() * 0.6 + 0.2, random() - 0.5).normalize(),
        turns: 2.5 + random() * 1.2 + index * 0.4,
        rest: new Vector3(index === 0 ? -0.95 : 0.95, SIZE / 2, index === 0 ? 0.1 : 0.45),
        start: new Vector3(-4.4 + index * 0.6, 6.2, -1.2 + index * 0.5),
        delay: index * 140,
      };
    });
  };

  /** Falls, bounces three times and settles; `u` is the share of the throw already played (0 to 1). */
  const place = (mesh: Mesh, throwOf: Throw, ms: number) => {
    const total = THROW_MS - throwOf.delay;
    const t = Math.min(1, Math.max(0, (ms - throwOf.delay) / total));
    const rest = throwOf.rest;
    // Contacts with the floor, as a share of the throw, and the apex of the arc that follows each one.
    const contacts = [0.22, 0.46, 0.68, 0.84, 0.94] as const;
    const apex = [0, 1.7, 0.75, 0.3, 0.09] as const;
    const travel = ease(Math.min(1, t / 0.9));
    const x = throwOf.start.x + (rest.x - throwOf.start.x) * travel;
    const z = throwOf.start.z + (rest.z - throwOf.start.z) * travel;
    let y = rest.y;

    if (t < contacts[0]) {
      const k = t / contacts[0];

      y = throwOf.start.y + (rest.y - throwOf.start.y) * k * k;
    } else {
      for (let i = 1; i < contacts.length; i++) {
        if (t < contacts[i]!) {
          const k = (t - contacts[i - 1]!) / (contacts[i]! - contacts[i - 1]!);

          y = rest.y + apex[i]! * 4 * k * (1 - k);
          break;
        }
      }
    }

    mesh.position.set(x, y, z);

    const spin = (1 - ease(Math.min(1, t / 0.95))) ** 2 * throwOf.turns * Math.PI * 2;

    mesh.quaternion.setFromAxisAngle(throwOf.axis, spin).multiply(throwOf.target);
    mesh.visible = ms >= throwOf.delay;
  };

  const settle = (throws: readonly Throw[]) => {
    dice.forEach((mesh, index) => place(mesh, throws[index]!, THROW_MS + 1_000));
    render();
  };

  const loop = (now: number) => {
    if (disposed) return;

    const ms = now - startedAt;

    dice.forEach((mesh, index) => place(mesh, plan[index]!, ms));
    render();

    if (ms < THROW_MS) frame = requestAnimationFrame(loop);
  };

  return {
    roll(values, round, elapsed = 0) {
      cancelAnimationFrame(frame);
      plan = plan2(values, round);

      if (elapsed >= THROW_MS) return settle(plan);

      startedAt = performance.now() - elapsed;
      frame = requestAnimationFrame(loop);
    },
    rest(values, round) {
      cancelAnimationFrame(frame);
      plan = plan2(values, round);
      settle(plan);
    },
    resize(ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(340, 300, false);
      render();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      geometry.dispose();
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      renderer.dispose();
    },
  };
}
