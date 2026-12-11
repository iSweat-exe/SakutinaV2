import { useEffect, useRef, useState } from "react";

import type { RouletteView } from "@sakutina/activity-protocol";
import { remainingMs } from "@/shared/lib/format.ts";
import { POCKET_DEG, WHEEL_ORDER } from "./rules.ts";

export const SPIN_SECONDS = 6.2;

/**
 * The wheel turns the way the design does: five turns plus a random part, the ball the other way, then it drops.
 * Once per round: later messages of the same spin (wallets refreshing) must not make it turn again.
 */
export function useWheelSpin(view: RouletteView, viewAt: number): Readonly<{ wheel: number; ball: number; seconds: number }> {
  const [angles, setAngles] = useState({ wheel: 0, ball: 0, seconds: 0 });
  const wheel = useRef(0);
  const ball = useRef(0);
  const spun = useRef(0);

  useEffect(() => {
    if (view.phase !== "spin" || view.result === null || spun.current === view.round) return;

    spun.current = view.round;

    const index = WHEEL_ORDER.indexOf(view.result);
    const left = view.deadline ? remainingMs(view.deadline, viewAt) / 1_000 : SPIN_SECONDS;

    wheel.current += 360 * 5 + Math.random() * 360;
    const fin = ((((index + 0.5) * POCKET_DEG + wheel.current) % 360) + 360) % 360;

    ball.current = fin + 360 * Math.floor((ball.current - 360 * 4 - fin) / 360);
    setAngles({ wheel: wheel.current, ball: ball.current, seconds: Math.min(SPIN_SECONDS, left) });
  }, [view.phase, view.round, view.result, view.deadline, viewAt]);

  return angles;
}
