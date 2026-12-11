import { useCallback, useEffect, useRef } from "react";

/** Timeouts that are all cleared when the component unmounts; `cancel` drops the pending ones (a new run starts). */
export function useTimeouts(): Readonly<{ later: (fn: () => void, ms: number) => void; cancel: () => void }> {
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const cancel = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  useEffect(() => cancel, [cancel]);

  return { later, cancel };
}
