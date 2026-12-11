import { useEffect, useRef, useState } from "react";

import { fmt } from "@/shared/lib/format.ts";
import { Coin } from "./coin.tsx";

/** A coin and an amount in a pill. */
export function Pill({ value }: { value: number | string }) {
  return (
    <div className="pill">
      <Coin />
      <span className="dsp" style={{ fontSize: 22 }}>
        {typeof value === "number" ? fmt(value) : value}
      </span>
    </div>
  );
}

/** The wallet pill pulses each time its value moves, and the number runs from the old value to the new one. */
export function WalletPill({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [pulse, setPulse] = useState(0);
  const from = useRef(value);

  useEffect(() => {
    if (value === from.current) return;

    const start = from.current;
    const steps = 22;
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      setShown(Math.round(start + (value - start) * (step / steps)));

      if (step >= steps) {
        clearInterval(timer);
        setPulse((n) => n + 1);
      }
    }, 28);

    from.current = value;

    return () => clearInterval(timer);
  }, [value]);

  return (
    <div className={`pill wp${pulse % 2}`}>
      <Coin />
      <span className="dsp" style={{ fontSize: 22 }}>
        {fmt(shown)}
      </span>
    </div>
  );
}
