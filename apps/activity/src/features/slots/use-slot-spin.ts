import { useCallback, useEffect, useRef, useState } from "react";

import type { SlotsSpin, SlotsView } from "@sakutina/activity-protocol";
import { useTimeouts } from "@/shared/hooks/use-timeouts.ts";
import { shownWallet } from "@/shared/lib/balance.ts";
import {
  NORMAL_TIMING,
  TURBO_TIMING,
  columnsFor,
  isNearMiss,
  tierOf,
  winningCells,
  type Column,
  type ReelState,
  type Tier,
} from "./reels.ts";

type Phase = "idle" | "spin" | "result";

/** How long a lever pull waits for the server before the screen lets the player try again. */
const ANSWER_MS = 4_000;

/**
 * Plays a settled spin on screen. The server has already settled the money and its balance holds the stake taken and
 * the win paid; the screen only hides the win until the reels stop (`shownWallet`), so the wallet never depends on
 * what was displayed before and a credit that lands mid-spin shows at once. A spin already on the server when the
 * screen opens was seen before: only those that arrive afterwards animate. A new spin can start as soon as the reels
 * have stopped, and a click on a turning machine stops it short.
 */
export function useSlotSpin(view: SlotsView, turbo: boolean, errorAt: number) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [awaiting, setAwaiting] = useState(false);
  const [reels, setReels] = useState<readonly ReelState[]>(["rest", "rest", "rest"]);
  const [columns, setColumns] = useState<Column[]>(() => columnsFor(["lemon", "plum", "cherry"]));
  const [winCells, setWinCells] = useState<ReadonlySet<number>>(new Set());
  const [tease, setTease] = useState(false);
  const [fast, setFast] = useState(false);
  const [lever, setLever] = useState(0);
  const [tier, setTier] = useState<Tier>("none");
  const [won, setWon] = useState(0);
  const [wonShown, setWonShown] = useState(0);
  const [hidden, setHidden] = useState<Readonly<{ win: number; jackpot: number }>>({ win: 0, jackpot: 0 });
  const [shake, setShake] = useState(0);
  const { later, cancel } = useTimeouts();
  const seen = useRef(view.spin?.id ?? 0);
  const playing = useRef<SlotsSpin | null>(null);
  const answer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const settle = useCallback(
    (spin: SlotsSpin, ramp: boolean) => {
      const total = spin.payout + spin.jackpot;
      const level = tierOf(spin);

      playing.current = null;
      setReels(["stop", "stop", "stop"]);
      setTease(false);
      setFast(false);
      setPhase("result");
      setWinCells(winningCells(spin.reels));
      setWon(total);
      setTier(level);
      setHidden({ win: 0, jackpot: 0 });

      if (level === "jp") setShake((n) => (n % 2) + 1);

      if (!(total > 0)) return;

      if (!ramp) return setWonShown(total);

      const steps = 12;

      for (let i = 1; i <= steps; i += 1) later(() => setWonShown(Math.round(total * (i / steps))), i * 25);
    },
    [later],
  );

  useEffect(() => {
    const spin = view.spin;

    if (!spin || spin.id === seen.current) return;

    seen.current = spin.id;
    clearTimeout(answer.current);
    setAwaiting(false);
    cancel();

    const timing = turbo ? TURBO_TIMING : NORMAL_TIMING;
    const near = !turbo && isNearMiss(spin.reels);
    const last = timing.stops[2] + (near ? timing.tease : 0);

    playing.current = spin;
    setHidden({ win: spin.payout + spin.jackpot, jackpot: spin.jackpot });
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

    if (near) later(() => setTease(true), timing.stops[1] + 100);

    timing.stops.forEach((ms, index) =>
      later(
        () => {
          setReels((current) => current.map((state, i) => (i === index ? "stop" : state)));
        },
        index === 2 ? last : ms,
      ),
    );

    later(() => settle(spin, true), last + timing.settle);
    later(() => setPhase("idle"), last + timing.settle + (tierOf(spin) === "big" || tierOf(spin) === "jp" ? 2_400 : 500));
  }, [view.spin, turbo, later, cancel, settle]);

  // A refusal means no spin is coming: free the lever.
  useEffect(() => {
    if (errorAt === 0) return;

    clearTimeout(answer.current);
    setAwaiting(false);
  }, [errorAt]);

  useEffect(() => () => clearTimeout(answer.current), []);

  /** The lever was pulled: no second pull until the server answers (it would only be refused). */
  const sent = useCallback(() => {
    setAwaiting(true);
    clearTimeout(answer.current);
    answer.current = setTimeout(() => setAwaiting(false), ANSWER_MS);
  }, []);

  /** Click on a turning machine: the reels stop now and the result shows. */
  const skip = useCallback(() => {
    const spin = playing.current;

    if (!spin) return;

    cancel();
    settle(spin, false);
    later(() => setPhase("idle"), 400);
  }, [cancel, settle, later]);

  return {
    phase,
    awaiting,
    reels,
    columns,
    winCells,
    tease,
    fast,
    lever,
    tier,
    won,
    wonShown,
    wallet: shownWallet(view.balance, hidden.win),
    // The server's pot already lost the jackpot that this spin takes: put it back until the reels say so.
    pot: view.pot + hidden.jackpot,
    shake,
    sent,
    skip,
  };
}
