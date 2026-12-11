import { useEffect, useRef, useState } from "react";

import type { DicePhase } from "@sakutina/activity-protocol";
import { createDiceScene, type DiceScene } from "./dice-scene.ts";

type Props = Readonly<{
  /** The two dice of this round (known from the start of the roll); `null` before any throw. */
  values: readonly [number, number] | null;
  phase: DicePhase;
  round: number;
  /** Skips the throw and shows the dice at rest (the player asked for less motion). */
  still: boolean;
}>;

const PIPS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** What shows when the browser gives no WebGL: two flat dice, same faces. */
function FlatDie({ value }: { value: number }) {
  return (
    <div className="dc-flat">
      {Array.from({ length: 9 }, (_, cell) => (
        <i key={cell} className={PIPS[value]?.includes(cell) ? `on${value === 1 || value === 4 ? " r" : ""}` : ""} />
      ))}
    </div>
  );
}

/** The 3D dice (Three.js). They are thrown when a roll starts and left at rest otherwise. */
export default function DiceStage({ values, phase, round, still }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<DiceScene | null>(null);
  const shown = useRef<readonly [number, number]>([3, 4]);
  const [failed, setFailed] = useState(false);

  if (values) shown.current = values;

  useEffect(() => {
    const element = canvas.current;

    if (!element) return;

    try {
      // The stage is scaled to the window: render at the pixel density the player really sees.
      const scale = element.getBoundingClientRect().width / 340 || 1;

      scene.current = createDiceScene(element, Math.min(3, Math.max(1, window.devicePixelRatio * scale)));
      scene.current.rest(shown.current, round);
    } catch {
      setFailed(true);
    }

    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
    // The scene is built once; the effect below drives it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!scene.current) return;

    // Keyed on the phase and the round only: the view is re-sent every second and must not restart the throw.
    if (phase === "roll" && !still) scene.current.roll(shown.current, round);
    else scene.current.rest(shown.current, round);
  }, [phase, round, still]);

  if (failed) {
    return (
      <div className={`dc-flats${phase === "roll" ? " roll" : ""}`}>
        <FlatDie value={shown.current[0]} />
        <FlatDie value={shown.current[1]} />
      </div>
    );
  }

  return <canvas ref={canvas} className="dc-canvas" width={340} height={300} aria-hidden="true" />;
}
