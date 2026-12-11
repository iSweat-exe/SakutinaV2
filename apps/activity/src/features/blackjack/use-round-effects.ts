import { useEffect, useRef, useState } from "react";

import type { SeatView, TableView } from "@sakutina/activity-protocol";

export type WinFx = "none" | "win" | "bj";

const BANNER_MS = 3_600;

/** The one-off effects of a round on this player's own screen: shoe shake, bust shake and flash, win banner, level-up. */
export function useRoundEffects(table: TableView, me: SeatView | undefined, settled: boolean) {
  const [shoe, setShoe] = useState(0);
  const [shake, setShake] = useState(0);
  const [flash, setFlash] = useState(0);
  const [fx, setFx] = useState<WinFx>("none");
  const [levelUp, setLevelUp] = useState<number | null>(null);
  const knownLevel = useRef<number | null>(null);

  // Each card dealt shakes the shoe.
  const cardCount = table.seats.reduce((sum, seat) => sum + seat.hand.length, 0) + table.dealer.length;

  useEffect(() => {
    setShoe((n) => n + 1);
  }, [cardCount]);

  const bust = me?.status === "bust";

  useEffect(() => {
    if (bust) {
      setShake((n) => (n % 2) + 1);
      setFlash((n) => (n % 2) + 1);
    }
  }, [bust, table.round]);

  const outcome = settled ? (me?.outcome ?? null) : null;

  useEffect(() => {
    if (outcome === "blackjack" || outcome === "win") {
      setFx(outcome === "blackjack" ? "bj" : "win");

      const timer = setTimeout(() => setFx("none"), BANNER_MS);

      return () => clearTimeout(timer);
    }

    setFx("none");
  }, [outcome, table.round]);

  const level = table.level?.level ?? null;

  useEffect(() => {
    if (level === null) return;

    if (knownLevel.current !== null && level > knownLevel.current) {
      setLevelUp(level);

      const timer = setTimeout(() => setLevelUp(null), BANNER_MS);

      knownLevel.current = level;

      return () => clearTimeout(timer);
    }

    knownLevel.current = level;
  }, [level]);

  return { shoe, shake, flash, fx, levelUp };
}
