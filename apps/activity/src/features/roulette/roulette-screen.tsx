import { useState } from "react";

import type { RouletteView } from "@sakutina/activity-protocol";
import { BIG_CONFETTI, SMALL_CONFETTI } from "@/shared/lib/confetti.ts";
import { fmt, remainingMs } from "@/shared/lib/format.ts";
import { useEnterGame } from "@/shared/hooks/use-enter-game.ts";
import { useErrorToast } from "@/shared/hooks/use-error-toast.ts";
import { useTick } from "@/shared/hooks/use-tick.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { GameHeader } from "@/shared/ui/game-header.tsx";
import { Tag } from "@/shared/ui/tag.tsx";
import { ConnectionToast, Toast } from "@/shared/ui/toast.tsx";
import { BettingBoard } from "./betting-board.tsx";
import { BetControls } from "./bet-controls.tsx";
import { ROULETTE_ERRORS } from "./messages.ts";
import { PlayerCards } from "./player-cards.tsx";
import { FullNumberBanner, ResultBanner } from "./result-banner.tsx";
import { COLOR_NAMES, toneOf, wins } from "./rules.ts";
import { History, SpinStatus } from "./status.tsx";
import { useSlip } from "./use-slip.ts";
import { useWheelSpin } from "./use-wheel-spin.ts";
import { Wheel } from "./wheel.tsx";

type Props = Readonly<{ connection: Connection; onBack: () => void; spectator?: boolean }>;

export function RouletteScreen({ connection, onBack, spectator = false }: Props) {
  const { roulette, send } = connection;

  useEnterGame(send, spectator);

  if (!roulette) return null;

  return <RouletteBody view={roulette} connection={connection} onBack={onBack} spectator={spectator} />;
}

function readyLabel(view: RouletteView, committed: boolean, total: number): string {
  if (view.phase === "spin") return "LA BILLE TOURNE";
  if (view.phase !== "bet") return "TIRAGE SUIVANT…";
  if (committed) return "EN ATTENTE…";

  const poor = view.balance !== null && view.balance < view.limits.min && total === 0;

  if (poor) return "PLUS DE JETONS";
  if (total > 0 && total < view.limits.min) return `MISE MIN. ${view.limits.min}`;

  return `PRÊT${total ? ` · ${fmt(total)}` : ""}`;
}

function statusLabel(view: RouletteView, committed: boolean, seconds: number, result: number | null): string {
  if (result !== null) return `Le ${result}, ${COLOR_NAMES[toneOf(result)].toLowerCase()}`;
  if (view.phase === "spin") return "Rien ne va plus…";
  if (view.phase === "bet" && committed) return "En attente des autres…";

  return `Faites vos jeux · ${seconds} s`;
}

function RouletteBody({
  view,
  connection,
  onBack,
  spectator,
}: {
  view: RouletteView;
  connection: Connection;
  onBack: () => void;
  spectator: boolean;
}) {
  const { rouletteAt: viewAt, send, error, errorAt, online } = connection;
  const [chip, setChip] = useState<number>(10);
  const slip = useSlip(view, chip);
  const angles = useWheelSpin(view, viewAt);
  const shownError = useErrorToast(error, errorAt, ROULETTE_ERRORS);

  // A smooth countdown bar needs more than the one message the server sends per phase.
  useTick();

  const landed = view.phase === "result";
  const result = landed ? view.result : null;
  const mine = view.players.find((player) => player.memberId === view.you);
  const net = mine?.net ?? null;
  const tone = result === null ? "g" : toneOf(result);
  const remaining = remainingMs(view.deadline, viewAt);
  const seconds = Math.ceil(remaining / 1_000);
  const fullNumber = result !== null && Object.keys(slip.slip).some((key) => key.startsWith("n") && wins(key, result));
  const fx = fullNumber ? "plein" : (net ?? 0) > 0 ? "win" : "none";
  const canReady = view.phase === "bet" && (slip.committed || slip.total >= view.limits.min);
  const progress = view.phase === "bet" && view.deadline ? Math.max(0, (remaining / view.deadline.durationMs) * 100) : 0;

  return (
    <div
      className={fx === "plein" && landed ? "shk1" : ""}
      key={fx === "plein" && landed ? `plein-${view.round}` : "calm"}
      style={{ position: "absolute", inset: 0 }}
    >
      <GameHeader title="ROULETTE" extra={<Tag>Tirage {view.round}</Tag>} level={view.level} wallet={slip.wallet} onBack={onBack} />
      <ConnectionToast online={online} />

      <Wheel angles={angles} result={result} round={view.round} landed={landed} />
      <SpinStatus text={statusLabel(view, slip.committed, seconds, result)} progress={progress} urgent={seconds <= 5} />
      <History numbers={view.history} round={view.round} />

      <BettingBoard slip={slip.slip} result={result} slips={view.slips} you={view.you} onPlace={slip.place} />
      <BetControls
        chip={chip}
        onChip={setChip}
        canUndo={slip.canUndo}
        canClear={slip.canClear}
        canRebet={slip.canRebet}
        onUndo={slip.undo}
        onClear={slip.clear}
        onRebet={slip.rebet}
        committed={slip.committed}
        canReady={canReady}
        readyText={readyLabel(view, slip.committed, slip.total)}
        onReady={() => send(slip.committed ? { type: "roulette_unready" } : { type: "roulette_ready", bets: slip.draft })}
      />
      <PlayerCards
        players={view.players}
        you={view.you}
        spectator={spectator}
        round={view.round}
        landed={landed}
        slip={slip.slip}
        slipTotal={slip.total}
        committed={slip.committed}
      />

      {landed && fx !== "none" && (
        <div key={`conf-${view.round}`}>
          <Confetti pieces={fx === "plein" ? BIG_CONFETTI : SMALL_CONFETTI} />
        </div>
      )}
      {landed && fx === "plein" && <FullNumberBanner round={view.round} />}
      {landed && result !== null && <ResultBanner result={result} tone={tone} net={net} round={view.round} />}
      {shownError && <Toast>{shownError}</Toast>}
    </div>
  );
}
