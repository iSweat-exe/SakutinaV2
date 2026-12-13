import { useEffect, useRef, useState } from "react";

import { PlayerName } from "@/shared/ui/dev-name.tsx";
import type { SnakeView } from "@sakutina/activity-protocol";
import { fmt, remainingMs } from "@/shared/lib/format.ts";
import { useTick } from "@/shared/hooks/use-tick.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { BackButton } from "@/shared/ui/back-button.tsx";
import { Chip } from "@/shared/ui/chip.tsx";
import { Coin } from "@/shared/ui/coin.tsx";
import { outline } from "@/shared/ui/outline.ts";
import { BET_COLORS, slotColor } from "./constants.ts";

type Props = Readonly<{ view: SnakeView; send: Connection["send"]; spectator: boolean; onBack: () => void }>;

function readyLabel({
  spectator,
  ready,
  waiting,
  poor,
  left,
}: {
  spectator: boolean;
  ready: boolean;
  waiting: boolean;
  poor: boolean;
  left: number | null;
}): string {
  if (spectator) return "Tu regardes la partie";
  if (waiting) return "En attente d'un autre joueur";
  if (ready) return `En attente des autres…${left !== null ? ` ${left}s` : ""}`;

  return poor ? "Pas assez de jetons" : "JE SUIS PRÊT";
}

/** Stake of the match: the first player ready fixes the amount for everyone. */
export function BetPanel({ view, send, spectator, onBack }: Props) {
  const [pick, setPick] = useState<number | null>(null);
  const received = useRef(Date.now());
  const me = view.players.find((player) => player.memberId === view.you);
  const ready = me?.ready ?? false;
  const chosen = view.bet ?? pick ?? view.bets[1] ?? view.bets[0] ?? 0;
  const poor = (view.balance ?? 0) < chosen;
  const waiting = view.present < 2;
  const readyCount = view.players.filter((player) => player.ready).length;
  const lockedOut = (value: number) => ready || (view.bet !== null && view.bet !== value);

  useEffect(() => {
    received.current = Date.now();
  }, [view.deadline]);

  useTick(250, view.deadline !== null);

  const left = view.deadline ? Math.ceil(remainingMs(view.deadline, received.current) / 1000) : null;

  return (
    <div className="sn-ov" style={{ background: "rgba(14,7,38,.78)", borderRadius: 24 }}>
      <div className="panel sn-betp">
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="dsp" style={{ fontSize: 38, ...outline(8), textShadow: "0 5px 0 var(--ink)" }}>
            Mise de départ
          </div>
          <div className="sn-fr" style={{ fontSize: 15 }}>
            Tout le monde mise la même somme. Le meilleur des 3 manches remporte la cagnotte.
          </div>
          <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 4 }}>
            {view.bets.map((value) => (
              <button
                key={value}
                className={`sn-cbtn${chosen === value ? " sn-sel" : ""}`}
                onClick={() => setPick(value)}
                disabled={spectator || lockedOut(value)}
                aria-label={`Mise ${value}`}
                style={{ opacity: lockedOut(value) && chosen !== value ? 0.45 : 1 }}
              >
                <Chip color={BET_COLORS[value] ?? "#8b4dff"} value={value} style={{ width: 76, height: 76 }} />
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 2 }}>
            <span className="dsp" style={{ fontSize: 22 }}>
              Cagnotte
            </span>
            <Coin />
            <b className="dsp" style={{ fontSize: 36, color: "var(--y)", ...outline(7) }}>
              {fmt(chosen * Math.max(view.present, readyCount))}
            </b>
          </div>
          <div className="sn-fr" style={{ lineHeight: 1.5, marginTop: 4 }}>
            · Bords = téléportation de l'autre côté
            <br />
            · Bonus : à garder (Espace) · Malus : consommés tout de suite
            <br />· Dernier en vie = manche gagnée
          </div>
          <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
            <button
              className="btn btn-y lg keep"
              style={{ width: "100%" }}
              disabled={spectator || (!ready && (waiting || poor))}
              onClick={() => send(ready ? { type: "snake_unready" } : { type: "snake_ready", bet: chosen })}
            >
              {readyLabel({ spectator, ready, waiting, poor, left })}
            </button>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 36 }}>
              <BackButton onClick={onBack} />
              {ready && <span className="sn-fr">Clique à nouveau pour annuler et récupérer ta mise.</span>}
            </div>
          </div>
        </div>
        <div style={{ width: 300, display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="dsp" style={{ fontSize: 24, marginBottom: 6 }}>
            Dans la partie · {readyCount}
          </div>
          {view.players.map((player) => (
            <div key={player.memberId} className="sn-rdy">
              <PlayerAvatar id={player.memberId} name={player.name} size={38} font={17} style={{ background: slotColor(player.slot) }} />
              <b className="dsp" style={{ fontSize: 19, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <PlayerName id={player.memberId} name={player.name} />
              </b>
              <span className="dsp" style={{ fontSize: 16, color: player.ready ? "#3be07a" : "#9b8bd6" }}>
                {player.ready ? "Prêt" : "Hésite…"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
