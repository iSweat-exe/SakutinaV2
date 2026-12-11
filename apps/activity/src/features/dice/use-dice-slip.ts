import { useEffect, useState } from "react";

import type { DiceView } from "@sakutina/activity-protocol";

type Entry = Readonly<{ id: string; amount: number }>;
type Slip = Readonly<Record<string, number>>;

const sum = (slip: Slip): number => Object.values(slip).reduce((total, amount) => total + amount, 0);

/** The slip being composed (an amount per spot), and what the buttons do to it; once sent, the server's copy is shown. */
export function useDiceSlip(view: DiceView, chip: number) {
  const [draft, setDraft] = useState<Slip>({});
  const [order, setOrder] = useState<readonly Entry[]>([]);
  const [last, setLast] = useState<Slip>({});
  const committed = view.mine !== null;
  const slip = view.mine ?? draft;
  const total = sum(slip);
  const balance = view.balance ?? 0;
  const open = view.phase === "bet" && !committed;

  useEffect(() => {
    if (view.phase === "bet" && !view.mine) {
      setDraft({});
      setOrder([]);
    }
  }, [view.round, view.phase, view.mine]);

  useEffect(() => {
    if (view.mine) setLast(view.mine);
  }, [view.mine]);

  const maxOf = (id: string) => view.spots.find((spot) => spot.id === id)?.max ?? 0;
  const fits = (running: number, current: Slip, id: string, amount: number) =>
    running + amount <= balance && running + amount <= view.limits.max && (current[id] ?? 0) + amount <= maxOf(id);

  const place = (id: string): string | null => {
    if (!open) return null;

    if (total + chip > balance) return "Tu n'as pas assez de pièces.";
    if (total + chip > view.limits.max) return `Maximum ${view.limits.max} par lancer.`;
    if ((draft[id] ?? 0) + chip > maxOf(id)) return `Maximum ${maxOf(id)} sur ce pari.`;

    setDraft((current) => ({ ...current, [id]: (current[id] ?? 0) + chip }));
    setOrder((current) => [...current, { id, amount: chip }]);

    return null;
  };

  const undo = () => {
    const entry = order.at(-1);

    if (!entry || !open) return;

    setOrder(order.slice(0, -1));
    setDraft((current) => {
      const next = { ...current, [entry.id]: (current[entry.id] ?? 0) - entry.amount };

      if ((next[entry.id] ?? 0) <= 0) delete next[entry.id];

      return next;
    });
  };

  const clear = () => {
    setDraft({});
    setOrder([]);
  };

  const again = () => {
    const next: Record<string, number> = {};
    const added: Entry[] = [];
    let running = 0;

    for (const [id, amount] of Object.entries(last)) {
      if (!fits(running, next, id, amount)) continue;

      next[id] = amount;
      added.push({ id, amount });
      running += amount;
    }

    setDraft(next);
    setOrder(added);
  };

  return {
    draft,
    slip,
    total,
    committed,
    open,
    wallet: balance - (committed ? 0 : total),
    place,
    undo,
    clear,
    again,
    last: sum(last),
    canUndo: open && order.length > 0,
    canAgain: open && sum(last) > 0,
  };
}
