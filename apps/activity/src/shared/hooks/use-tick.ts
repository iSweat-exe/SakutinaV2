import { useEffect, useState } from "react";

/** Re-renders every `ms` so a countdown computed from `Date.now()` keeps moving between server messages. */
export function useTick(ms = 250, active = true): void {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!active) return;

    const timer = setInterval(() => setTick((n) => n + 1), ms);

    return () => clearInterval(timer);
  }, [ms, active]);
}
