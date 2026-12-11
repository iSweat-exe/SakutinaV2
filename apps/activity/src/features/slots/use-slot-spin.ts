import { useEffect, useRef, useState } from "react";

import type { SlotsView } from "@sakutina/activity-protocol";
import { useTimeouts } from "@/shared/hooks/use-timeouts.ts";
import {
  SETTLE_MS,
  STOP_MS,
  TEASE_MS,
  columnsFor,
  isNearMiss,
  tierOf,
  winningCells,
  type Column,
  type ReelState,
  type Tier,
} from "./reels.ts";

type Phase = "idle" | "spin" | "result";

/**
 * Plays a settled spin on screen. The server has already settled the money: the stake leaves the wallet now and the win
 * only shows once the reels stop. A spin already on the server when the screen opens was seen before, so only those
 * that arrive afterwards animate. While nothing turns, wallet and pot follow the server (a /work done elsewhere, other
 * players' losses).
 */
export function useSlotSpin(view: SlotsView) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [reels, setReels] = useState<readonly ReelState[]>(["rest", "rest", "rest"]);
  const [columns, setColumns] = useState<Column[]>(() => columnsFor(["lemon", "plum", "cherry"]));
  const [winCells, setWinCells] = useState<ReadonlySet<number>>(new Set());
  const [tease, setTease] = useState(false);
  const [fast, setFast] = useState(false);
  const [lever, setLever] = useState(0);
  const [tier, setTier] = useState<Tier>("none");
  const [won, setWon] = useState(0);
  const [wonShown, setWonShown] = useState(0);
  const [wallet, setWallet] = useState(view.balance ?? 0);
  const [pot, setPot] = useState(view.pot);
  const [shake, setShake] = useState(0);
  const { later, cancel } = useTimeouts();
  const seen = useRef(view.spin?.id ?? 0);
  const shownWallet = useRef(wallet);

  shownWallet.current = wallet;

  useEffect(() => {
    if (phase !== "idle") return;

    setWallet(view.balance ?? 0);
    setPot(view.pot);
  }, [phase, view.balance, view.pot]);

  useEffect(() => {
    const spin = view.spin;

    if (!spin || spin.id === seen.current) return;

    seen.current = spin.id;
    cancel();

    const outcome = winningCells(spin.reels);
    const near = isNearMiss(spin.reels);
    const total = spin.payout + spin.jackpot;
    const level = tierOf(spin);
    const stops = [STOP_MS[0], STOP_MS[1], STOP_MS[2] + (near ? TEASE_MS : 0)] as const;

    setWallet(shownWallet.current - spin.bet);
    setPhase("spin");
    setLever((n) => n + 1);
    setColumns(columnsFor(spin.reels));
    setReels(["spin", "spin", "spin"]);
    setWinCells(new Set());
    setWon(0);
    setWonShown(0);
    setTier("none");
    setFast(true);
    setTease(false);

    if (near) later(() => setTease(true), 1_700);

    stops.forEach((ms, index) =>
      later(() => {
        setReels((current) => current.map((state, i) => (i === index ? "stop" : state)));

        if (index === 2) {
          setTease(false);
          setFast(false);
        }
      }, ms),
    );

    later(() => {
      setPhase("result");
      setWinCells(outcome);
      setWon(total);
      setTier(level);
      setWallet(view.balance ?? 0);
      setPot(view.pot);

      if (level === "jp") setShake((n) => (n % 2) + 1);

      if (total > 0) {
        const steps = 22;

        for (let i = 1; i <= steps; i += 1) later(() => setWonShown(Math.round(total * (i / steps))), i * 30);
      }
    }, stops[2] + SETTLE_MS);

    later(() => setPhase("idle"), stops[2] + SETTLE_MS + (level === "big" || level === "jp" ? 3_600 : 900));
  }, [view.spin, view.balance, view.pot, later, cancel]);

  return { phase, reels, columns, winCells, tease, fast, lever, tier, won, wonShown, wallet, pot, shake };
}
