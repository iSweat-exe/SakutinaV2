import { useCallback, useEffect, useRef, useState } from "react";

import type { AdventureFailure, AdventureReply, AdventureActionType, AdventureResults } from "@sakutina/activity-protocol";

export type Remote<T> = Readonly<{
  data: T | null;
  failure: AdventureFailure | null;
  loading: boolean;
  /** Loads again without clearing what is shown (the numbers change in place). */
  reload: () => void;
  /** Replaces what is shown, for answers that already carry the new state. */
  set: (data: T) => void;
}>;

/**
 * Loads one view when the screen opens (and on `reload`). A late answer from an earlier call never replaces a newer one.
 * `load` must be stable: wrap it with `useCallback` over what it reads.
 */
export function useRemote<T extends AdventureActionType>(load: () => Promise<AdventureReply<T>>): Remote<AdventureResults[T]> {
  const [data, setData] = useState<AdventureResults[T] | null>(null);
  const [failure, setFailure] = useState<AdventureFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);

  const run = useCallback(() => {
    const mine = (generation.current += 1);

    void load().then((reply) => {
      if (mine !== generation.current) return;

      setLoading(false);

      if (reply.ok) {
        setData(reply.data);
        setFailure(null);
      } else {
        setFailure(reply);
      }
    });
  }, [load]);

  useEffect(() => {
    run();

    return () => {
      generation.current += 1;
    };
  }, [run]);

  const set = useCallback((next: AdventureResults[T]) => {
    generation.current += 1;
    setData(next);
    setFailure(null);
    setLoading(false);
  }, []);

  return { data, failure, loading, reload: run, set };
}
