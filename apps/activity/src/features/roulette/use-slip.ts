import { useEffect, useState } from "react";

import type { RouletteView } from "@sakutina/activity-protocol";
import { slipTotal } from "./rules.ts";

type Entry = Readonly<{ key: string; amount: number }>;

/**
 * The slip being composed (amount per cell) and what the buttons do to it. Once the slip is committed the server's copy
 * (`view.mine`) is the one shown. A new betting window empties the layout; last round's slip is kept for « Mêmes mises ».
 */
export function useSlip(view: RouletteView, chip: number) {
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [order, setOrder] = useState<readonly Entry[]>([]);
  const [last, setLast] = useState<Readonly<Record<string, number>>>({});
  const committed = view.mine !== null;
  const slip = view.mine ?? draft;
  const total = slipTotal(slip);
  const balance = view.balance ?? 0;

  useEffect(() => {
    if (view.phase === "bet" && !view.mine) {
      setDraft({});
      setOrder([]);
    }
  }, [view.round, view.phase, view.mine]);

  useEffect(() => {
    if (view.mine) setLast(view.mine);
  }, [view.mine]);

  const fits = (running: number, amount: number) => running + amount <= balance && running + amount <= view.limits.max;

  const place = (key: string) => {
    if (view.phase !== "bet" || committed || !fits(total, chip)) return;

    setDraft((current) => ({ ...current, [key]: (current[key] ?? 0) + chip }));
    setOrder((current) => [...current, { key, amount: chip }]);
  };

  const undo = () => {
    const entry = order.at(-1);

    if (!entry || committed) return;

    setOrder(order.slice(0, -1));
    setDraft((current) => {
      const next = { ...current, [entry.key]: (current[entry.key] ?? 0) - entry.amount };

      if ((next[entry.key] ?? 0) <= 0) delete next[entry.key];

      return next;
    });
  };

  const clear = () => {
    setDraft({});
    setOrder([]);
  };

  const rebet = () => {
    const next = { ...draft };
    const added: Entry[] = [];
    let running = total;

    for (const [key, amount] of Object.entries(last)) {
      if (!fits(running, amount)) continue;

      next[key] = (next[key] ?? 0) + amount;
      added.push({ key, amount });
      running += amount;
    }

    setDraft(next);
    setOrder((current) => [...current, ...added]);
  };

  const open = view.phase === "bet" && !committed;

  return {
    draft,
    slip,
    total,
    committed,
    wallet: balance - (committed ? 0 : total),
    place,
    undo,
    clear,
    rebet,
    canUndo: open && order.length > 0,
    canClear: open && total > 0,
    canRebet: open && Object.keys(last).length > 0,
  };
}
