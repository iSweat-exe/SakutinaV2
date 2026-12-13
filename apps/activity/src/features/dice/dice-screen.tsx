import { lazy, Suspense, useState } from "react";

import { PlayerName } from "@/shared/ui/dev-name.tsx";
import type { DiceView } from "@sakutina/activity-protocol";
import { useSettings } from "@/features/settings/settings.ts";
import { BIG_CONFETTI } from "@/shared/lib/confetti.ts";
import { fmt, remainingMs, signed } from "@/shared/lib/format.ts";
import { useEnterGame } from "@/shared/hooks/use-enter-game.ts";
import { useErrorToast } from "@/shared/hooks/use-error-toast.ts";
import { useTick } from "@/shared/hooks/use-tick.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { Chip } from "@/shared/ui/chip.tsx";
import { Coin } from "@/shared/ui/coin.tsx";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { GameHeader } from "@/shared/ui/game-header.tsx";
import { ConnectionToast, Toast } from "@/shared/ui/toast.tsx";
import { CHIPS, historyColor, SPOT_LOOKS, spotWins } from "./spots.ts";
import { useDiceSlip } from "./use-dice-slip.ts";

// Three.js only loads when a dice table opens: the lounge and the other games never pay for it.
const DiceStage = lazy(() => import("./dice-stage.tsx"));

type Props = Readonly<{ connection: Connection; onBack: () => void; spectator?: boolean }>;

export function DiceScreen({ connection, onBack, spectator = false }: Props) {
  const { dice, send } = connection;

  useEnterGame(send, spectator);

  if (!dice) return null;

  return <DiceBody view={dice} connection={connection} onBack={onBack} spectator={spectator} />;
}

const CONFETTI_FROM = 500;

function rollLabel(view: DiceView, committed: boolean, total: number): string {
  if (view.phase === "roll") return "ÇA ROULE…";
  if (view.phase === "result") return "RÉSULTAT";
  if (committed) return "EN ATTENTE…";

  return total > 0 ? `LANCER ${fmt(total)}` : "MISE D'ABORD";
}

function DiceBody({
  view,
  connection,
  onBack,
  spectator,
}: {
  view: DiceView;
  connection: Connection;
  onBack: () => void;
  spectator: boolean;
}) {
  const { diceAt, send, error, errorAt, online } = connection;
  const { values } = useSettings();
  const [chip, setChip] = useState<number>(10);
  const [hint, setHint] = useState<string | null>(null);
  const slip = useDiceSlip(view, chip);
  const shownError = useErrorToast(error, errorAt);

  // The countdown bar moves between the server's messages.
  useTick();

  const bet = view.phase === "bet";
  const result = view.phase === "result" && view.dice ? view.dice : null;
  const mine = view.players.find((player) => player.memberId === view.you);
  const net = mine?.net ?? null;
  const remaining = remainingMs(view.deadline, diceAt);
  const progress = bet && view.deadline ? Math.max(0, (remaining / view.deadline.durationMs) * 100) : 0;
  const others = view.players.filter((player) => player.memberId !== view.you);
  const stageTitle = bet ? "Les dés attendent" : view.phase === "roll" ? "Lancer !" : "Résultat";
  const phaseText = bet ? "Fais tes jeux" : view.phase === "roll" ? "Les dés roulent" : "Résultat";
  const canRoll = bet && (slip.committed || slip.total >= view.limits.min);
  const multiples = Object.fromEntries(view.spots.map((spot) => [spot.id, spot.mult]));

  const place = (id: string) => {
    setHint(slip.place(id));
    setTimeout(() => setHint(null), 2_600);
  };

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <GameHeader
        title="DÉS"
        level={view.level}
        wallet={slip.wallet}
        onBack={onBack}
        center={
          <div className="dsp" style={{ fontSize: 18, color: "var(--muted)", textAlign: "center", lineHeight: 1.3 }}>
            Mise {view.limits.min} à {fmt(view.limits.max)} par lancer · gain max {fmt(view.maxWin)} par pari
            <br />
            Avantage du casino : environ {String(view.edgePct).replace(".", ",")} %
          </div>
        }
      />
      <ConnectionToast online={online} />
      <div className="dc-felt" />

      <div style={{ position: "absolute", left: 44, top: 104, width: 340, height: 300, zIndex: 5 }}>
        <div className="dsp" style={{ textAlign: "center" }}>
          <span style={{ fontSize: 22, color: "#fff", WebkitTextStroke: "6px var(--ink)", paintOrder: "stroke fill" }}>{stageTitle}</span>
        </div>
        <Suspense fallback={null}>
          <DiceStage values={view.dice} phase={view.phase} round={view.round} still={values.reduceMotion} />
        </Suspense>
        {result && (
          <div key={view.round} className="dc-tot" style={{ top: 232 }}>
            {result[0] + result[1]}
          </div>
        )}
      </div>

      <div style={{ position: "absolute", left: 44, top: 430, width: 340, zIndex: 5 }}>
        <div
          className="dsp"
          style={{ fontSize: 16, color: "#fff", WebkitTextStroke: "5px var(--ink)", paintOrder: "stroke fill", marginBottom: 8 }}
        >
          Derniers lancers
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {Array.from({ length: 12 }, (_, index) => {
            const sum = view.history[index];

            return (
              <div key={index} className="dc-hs" style={{ background: sum === undefined ? "rgba(14,7,38,.35)" : historyColor(sum) }}>
                {sum ?? ""}
              </div>
            );
          })}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          left: 410,
          top: 112,
          width: 620,
          display: "grid",
          gridTemplateColumns: "repeat(12,1fr)",
          gap: "14px 8px",
          zIndex: 5,
        }}
      >
        {SPOT_LOOKS.map((look) => {
          const staked = slip.slip[look.id] ?? 0;
          const won = result ? spotWins(look.id, result) : false;
          const mult = multiples[look.id] ?? 0;
          const label = String(mult).replace(".", ",");

          return (
            <button
              key={look.id}
              className={`dc-spot${won ? " win" : ""}${result && !won ? " dim" : ""}`}
              style={{ gridColumn: `span ${look.span}`, height: look.height, background: look.bg }}
              disabled={!slip.open}
              onClick={() => place(look.id)}
              aria-label={`${look.name} ${look.sub} paie ×${label}`}
            >
              <span className="dc-sn">{look.name}</span>
              <span className="dc-sm">
                {look.sub} · ×{label}
              </span>
              {staked > 0 && <span className="dc-sb">{fmt(staked)}</span>}
            </button>
          );
        })}
      </div>
      {net !== null && result && net !== 0 && (
        <div key={view.round} className="dc-fl" style={{ left: 520, top: 520 }}>
          {signed(net)}
        </div>
      )}

      <div style={{ position: "absolute", left: 1050, top: 104, width: 190, display: "flex", flexDirection: "column", gap: 7, zIndex: 5 }}>
        <div className="dsp" style={{ fontSize: 16, color: "#fff", WebkitTextStroke: "5px var(--ink)", paintOrder: "stroke fill" }}>
          À la table
        </div>
        {others.slice(0, 5).map((player) => {
          const gain = result && player.net !== null ? player.net : null;

          return (
            <div key={player.memberId} className="dc-rw">
              <PlayerAvatar id={player.memberId} name={player.name} size={28} font={13} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="dsp" style={{ fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  <PlayerName id={player.memberId} name={player.name} />
                </div>
              </div>
              <div className="dsp" style={{ fontSize: 15, color: gain === null ? "#fff" : gain > 0 ? "#ffcf3f" : "#ff9ab5" }}>
                {gain !== null ? signed(gain) : player.ready ? fmt(player.total) : "…"}
              </div>
            </div>
          );
        })}
        <div className="dc-rl" style={{ marginTop: 8 }}>
          Le lancer est commun à toute la table. Chacun joue contre le casino, pas contre les autres.
        </div>
      </div>

      {hint && (
        <div className="dc-rl" style={{ position: "absolute", left: 24, top: 604, zIndex: 6 }}>
          {hint}
        </div>
      )}
      <div
        className="dc-bar"
        style={{
          position: "absolute",
          left: 24,
          right: 24,
          top: 620,
          height: 90,
          zIndex: 10,
          display: "flex",
          alignItems: "center",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {CHIPS.map((item) => (
            <button
              key={item.value}
              className={`dc-cb${chip === item.value ? " sel" : ""}`}
              onClick={() => setChip(item.value)}
              aria-label={`Jeton ${item.value}`}
            >
              <Chip color={item.color} value={item.value} style={{ width: 68, height: 68 }} />
            </button>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 120 }}>
          <div className="dsp" style={{ fontSize: 15, color: "var(--muted)" }}>
            Mise du lancer
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Coin />
            <b className="dsp" style={{ fontSize: 30, color: "var(--y)", WebkitTextStroke: "7px var(--ink)", paintOrder: "stroke fill" }}>
              {fmt(slip.total)}
            </b>
          </div>
        </div>
        <button className="btn btn-g sm" onClick={slip.undo} disabled={!slip.canUndo}>
          Annuler
        </button>
        <button className="btn btn-g sm" onClick={slip.clear} disabled={!slip.open || slip.total === 0}>
          Effacer
        </button>
        <button className="btn btn-g sm" onClick={slip.again} disabled={!slip.canAgain}>
          Rejouer {slip.last > 0 ? fmt(slip.last) : ""}
        </button>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
            <div className="dsp" style={{ fontSize: 15, color: "var(--muted)" }}>
              {phaseText}
            </div>
            <div className={`dc-tm${bet && remaining < 5_000 ? " low" : ""}`}>
              <i style={{ width: `${progress}%` }} />
            </div>
          </div>
          <button
            className={`btn ${slip.committed ? "btn-c" : "btn-y"} lg`}
            style={{ minWidth: 200, padding: "0 20px" }}
            disabled={!canRoll}
            onClick={() => send(slip.committed ? { type: "dice_unready" } : { type: "dice_ready", bets: slip.draft })}
          >
            {rollLabel(view, slip.committed, slip.total)}
          </button>
        </div>
      </div>

      {result && (net ?? 0) >= CONFETTI_FROM && !spectator && (
        <div key={`conf-${view.round}`}>
          <Confetti pieces={BIG_CONFETTI} />
        </div>
      )}
      {shownError && <Toast>{shownError}</Toast>}
    </div>
  );
}
