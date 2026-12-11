import { useEffect, useState } from "react";

import type { PokerView } from "@sakutina/activity-protocol";

/** The amount of the raise being composed; it resets to the minimum on each new turn. */
export function useRaise(view: PokerView, myTurn: boolean, currentBet: number) {
  const range = myTurn ? view.raise : null;
  const [amount, setAmount] = useState(0);

  useEffect(() => {
    setAmount(range?.min ?? 0);
  }, [view.hand, view.turn, range?.min]);

  const clamp = (value: number) => (range ? Math.max(range.min, Math.min(range.max, Math.round(value))) : 0);
  const shown = clamp(amount);
  const toCall = view.toCall;
  const pot = view.pot;

  return {
    range,
    amount: shown,
    allIn: range !== null && shown >= range.max,
    step: (blinds: number) => setAmount(shown + blinds),
    set: (value: number) => setAmount(clamp(value)),
    clampTo: clamp,
    presets: range
      ? ([
          ["Min", range.min],
          ["½ pot", currentBet + (pot + toCall) / 2],
          ["Pot", currentBet + pot + toCall],
          ["All-in", range.max],
        ] as const)
      : null,
  };
}
