"use client";

import { useEffect, useRef, useState } from "react";
import { short } from "@/lib/format";
import { useReducedMotion } from "@/lib/use-reduced-motion";

const DURATION_MS = 900;

/** Décélération marquée : le chiffre arrive vite puis se pose. */
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/**
 * Un chiffre qui monte de 0 (au montage) ou de sa valeur précédente (quand la période change) jusqu'à `value`.
 * Le texte exact est donné d'emblée aux lecteurs d'écran ; sans animation (préférence système), la valeur s'affiche telle quelle.
 */
export function CountUp({ value, className }: Readonly<{ value: number; className?: string }>) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (reduced) {
      from.current = value;
      return;
    }

    const start = from.current;
    const began = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - began) / DURATION_MS);
      const current = start + (value - start) * easeOutExpo(progress);

      from.current = current;
      setShown(current);

      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);

  return (
    <span className={className}>
      <span className="sr-only">{short(value)}</span>
      <span aria-hidden="true">{short(Math.round(reduced ? value : shown))}</span>
    </span>
  );
}
