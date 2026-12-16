import { useEffect, useMemo, useRef, useState } from "react";

import type { SlotsView } from "@sakutina/activity-protocol";
import { BIG_CONFETTI, SMALL_CONFETTI } from "@/shared/lib/confetti.ts";
import { fmt } from "@/shared/lib/format.ts";
import { useEnterGame } from "@/shared/hooks/use-enter-game.ts";
import { useErrorToast } from "@/shared/hooks/use-error-toast.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { GameHeader } from "@/shared/ui/game-header.tsx";
import { ConnectionToast, Toast } from "@/shared/ui/toast.tsx";
import { readJson, writeJson } from "@/shared/lib/storage.ts";
import { BetBar, Lever } from "./bet-bar.tsx";
import { Cabinet } from "./cabinet.tsx";
import { FeedPanel, PayTable } from "./side-panels.tsx";
import { useSlotSpin } from "./use-slot-spin.ts";

const BETS = [10, 25, 50, 100, 250, 500];
const TURBO_KEY = "sakutina.slots-turbo";

/** Turbo is a taste of the player, kept in this browser like the other settings. */
function useTurbo(): readonly [boolean, () => void] {
  const [turbo, setTurbo] = useState(() => (readJson(TURBO_KEY) as { on?: unknown }).on === true);

  return [
    turbo,
    () => {
      writeJson(TURBO_KEY, { on: !turbo });
      setTurbo(!turbo);
    },
  ];
}

type Props = Readonly<{ connection: Connection; onBack: () => void; spectator?: boolean }>;

export function SlotsScreen({ connection, onBack, spectator = false }: Props) {
  const { slots, send } = connection;

  useEnterGame(send, spectator);

  if (!slots) return null;

  return <SlotsBody view={slots} connection={connection} onBack={onBack} />;
}

/** Bets the server's limits allow; at least the minimum. */
function allowedBets(limits: SlotsView["limits"]): number[] {
  const allowed = BETS.filter((value) => value >= limits.min && value <= limits.max);

  return allowed.length > 0 ? allowed : [limits.min];
}

function SlotsBody({ view, connection, onBack }: { view: SlotsView; connection: Connection; onBack: () => void }) {
  const { send, error, errorAt, online } = connection;
  const bets = useMemo(() => allowedBets(view.limits), [view.limits]);
  const [bet, setBet] = useState(() => bets.find((value) => value >= 25) ?? bets[0]!);
  const [fresh, setFresh] = useState(0);
  const feedHead = useRef(view.feed[0]?.id ?? 0);
  const [turbo, toggleTurbo] = useTurbo();
  const machine = useSlotSpin(view, turbo, errorAt);
  const shownError = useErrorToast(error, errorAt);

  // A new head of the feed replays the entry animation of its row.
  useEffect(() => {
    const head = view.feed[0]?.id ?? 0;

    if (head !== feedHead.current) {
      feedHead.current = head;
      setFresh((n) => n + 1);
    }
  }, [view.feed]);

  const turning = machine.phase === "spin";
  // The reels stopped: the next pull can go right away, the win animation is only decoration.
  const busy = turning || machine.awaiting;
  const poor = (view.balance ?? 0) < bet;
  const bigWin = machine.phase === "result" && (machine.tier === "big" || machine.tier === "jp");

  const step = (direction: number) => {
    if (!turning) setBet(bets[Math.max(0, Math.min(bets.length - 1, bets.indexOf(bet) + direction))]!);
  };
  const max = () => {
    if (!turning) setBet(bets.filter((value) => value <= (view.balance ?? 0)).at(-1) ?? bets[0]!);
  };
  const spin = () => {
    if (turning) return machine.skip();

    if (busy || poor || !online) return;

    machine.sent();
    send({ type: "slots_spin", bet });
  };

  return (
    <div className={`${turbo ? "sl-turbo " : ""}${machine.shake ? `shk${machine.shake}` : ""}`} style={{ position: "absolute", inset: 0 }}>
      <GameHeader title="MACHINE À SOUS" level={view.level} wallet={machine.wallet} onBack={onBack} />
      <ConnectionToast online={online} />
      {shownError && (
        <Toast tone="info" size={34}>
          {shownError}
        </Toast>
      )}

      <FeedPanel feed={view.feed} fresh={fresh} />
      <Cabinet
        columns={machine.columns}
        reels={machine.reels}
        winCells={machine.winCells}
        tease={machine.tease}
        fast={machine.fast}
        pot={machine.pot}
        bet={bet}
        wonShown={machine.wonShown}
        small={machine.phase === "result" && machine.tier === "small" ? { amount: machine.won } : null}
      />
      <Lever pulls={machine.lever} onPull={spin} disabled={(busy && !turning) || poor} />
      <PayTable pays={view.pays} />
      <BetBar
        bet={bet}
        locked={turning}
        waiting={machine.awaiting && !turning}
        spinning={turning}
        poor={poor}
        turbo={turbo}
        onStep={step}
        onMax={max}
        onSpin={spin}
        onTurbo={toggleTurbo}
      />

      {bigWin && (
        <div key={`big-${view.spin?.id}`}>
          <Confetti pieces={machine.tier === "jp" ? BIG_CONFETTI : SMALL_CONFETTI} />
          <div className="resw">
            <div className="rays" />
            <div className={`sl-bt dsp${machine.tier === "jp" ? "" : " mid"}`}>{machine.tier === "jp" ? "JACKPOT !" : "GROS GAIN !"}</div>
            <div className="sl-bs dsp">+{fmt(machine.won)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
