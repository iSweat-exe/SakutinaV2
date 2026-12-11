import { useEffect, useRef, useState } from "react";

import type { TableView } from "@sakutina/activity-protocol";
import type { RoundResult } from "@/features/results/results.tsx";

/** The last settled round of this player, kept for the results screen once the table has moved on to the next one. */
export function useLastRound(table: TableView | null): RoundResult | null {
  const [last, setLast] = useState<RoundResult | null>(null);
  const seen = useRef(-1);

  useEffect(() => {
    if (!table || table.phase !== "finished" || seen.current === table.round) return;

    const me = table.seats.find((seat) => seat.memberId === table.you);

    if (!me) return;

    seen.current = table.round;
    setLast({ round: table.round, outcome: me.outcome, net: me.net ?? 0, walletAfter: table.balance ?? 0, level: table.level });
  }, [table]);

  return last;
}
