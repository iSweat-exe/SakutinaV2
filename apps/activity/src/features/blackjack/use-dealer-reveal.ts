import { useEffect, useRef, useState } from "react";

import type { TableView } from "@sakutina/activity-protocol";

/**
 * The server settles the dealer's hand in one go; the screen plays it back (flip, then one card at a time) so a
 * round reads like at a real table. Joining a table that is already finished shows the result at once.
 */
export function useDealerReveal(table: TableView): Readonly<{ visible: number; flipped: boolean; settled: boolean }> {
  const [stage, setStage] = useState<number>(-1);
  const previous = useRef<TableView["phase"] | null>(null);
  const dealerLength = table.dealer.length;

  useEffect(() => {
    const was = previous.current;

    previous.current = table.phase;

    if (table.phase !== "finished") {
      setStage(-1);

      return;
    }

    // Joined an already finished round: no replay.
    if (was === null || was === "finished") {
      setStage((current) => (current === -1 ? dealerLength + 2 : current));

      return;
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 700;

    setStage(0);
    timers.push(setTimeout(() => setStage(1), at));

    for (let extra = 0; extra < Math.max(0, dealerLength - 2); extra++) {
      at += 900;
      timers.push(setTimeout(() => setStage(2 + extra), at));
    }

    timers.push(setTimeout(() => setStage(dealerLength + 2), at + 800));

    return () => timers.forEach(clearTimeout);
  }, [table.phase, table.round, dealerLength]);

  const settled = table.phase === "finished" && stage >= dealerLength + 2;
  const flipped = table.phase !== "finished" ? false : stage >= 1;
  const visible = table.phase !== "finished" ? dealerLength : stage <= 1 ? Math.min(2, dealerLength) : Math.min(dealerLength, stage + 1);

  return { visible, flipped, settled };
}
