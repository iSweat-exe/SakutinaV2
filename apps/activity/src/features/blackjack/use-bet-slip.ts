import { useEffect, useRef, useState } from "react";

import type { SeatView, TableView } from "@sakutina/activity-protocol";

/** The bet being composed with the chips, and the amount « MISER » will send (the last bet when nothing was picked). */
export function useBetSlip(table: TableView, me: SeatView | undefined, wallet: number) {
  const { limits } = table;
  const [bet, setBet] = useState(0);
  const lastBet = useRef(Math.max(limits.min, 25));

  useEffect(() => {
    if (table.phase === "betting") setBet(0);
  }, [table.phase, table.round]);

  useEffect(() => {
    if (me && me.bet > 0) lastBet.current = me.bet;
  }, [me?.bet]);

  const amount = bet > 0 ? bet : Math.min(lastBet.current, wallet, limits.max);

  return {
    bet,
    amount,
    canBet: amount >= limits.min && amount <= wallet,
    canAdd: (value: number) => bet + value <= wallet && bet + value <= limits.max,
    add: (value: number) => setBet((current) => current + value),
    clear: () => setBet(0),
  };
}
