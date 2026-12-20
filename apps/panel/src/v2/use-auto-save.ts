"use client";

import { useEffect, useRef, useState } from "react";
import { useToast } from "./toast";

export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * Settings pages have no Save button: every change goes through here. The first value is the saved baseline; later
 * values are saved after `delay` ms of silence. `value` must be a primitive or a memoised object (it is compared with
 * `Object.is`). A failed save raises an error toast and leaves the page on "error" until the next change.
 */
export function useAutoSave<T>(
  value: T,
  save: (value: T) => Promise<void>,
  { delay = 600, label = "changes" }: Readonly<{ delay?: number; label?: string }> = {},
): SaveState {
  const toast = useToast();
  const [state, setState] = useState<SaveState>("idle");
  const saved = useRef(value);
  const latestSave = useRef(save);

  useEffect(() => {
    latestSave.current = save;
  });

  useEffect(() => {
    if (Object.is(value, saved.current)) return;
    let stale = false;
    const h = setTimeout(() => {
      setState("saving");
      latestSave.current(value).then(
        () => {
          if (stale) return;
          saved.current = value;
          setState("saved");
        },
        () => {
          if (stale) return;
          setState("error");
          toast.bad(`Could not save ${label}`, { key: `save:${label}` });
        },
      );
    }, delay);
    return () => {
      stale = true;
      clearTimeout(h);
    };
  }, [value, delay, label, toast]);

  return state;
}
