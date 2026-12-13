import { useEffect, useState } from "react";

import type { SnakePlayer, SnakeView } from "@sakutina/activity-protocol";
import { BIG_CONFETTI } from "@/shared/lib/confetti.ts";
import { fmt } from "@/shared/lib/format.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { slotColor } from "./constants.ts";
import { Pips } from "./player-bar.tsx";

type Props = Readonly<{ view: SnakeView; send: Connection["send"]; spectator: boolean; onBack: () => void }>;

const ellipsis = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;

function titleOf(winners: readonly { memberId: string }[], iWon: boolean, byId: ReadonlyMap<string, SnakePlayer>): string {
  if (winners.length > 1) return iWon ? "Égalité, cagnotte partagée" : "Égalité en tête";
  if (iWon) return "Tu remportes la cagnotte !";

  return `${byId.get(winners[0]?.memberId ?? "")?.name ?? "Personne"} remporte la cagnotte`;
}

/** Final table of the match; confetti falls for four seconds when you won something. */
export function FinalPanel({ view, send, spectator, onBack }: Props) {
  const rows = view.final ?? [];
  const byId = new Map(view.players.map((player) => [player.memberId, player]));
  const winners = rows.filter((row) => row.pay > 0);
  const iWon = winners.some((row) => row.memberId === view.you);
  const [confetti, setConfetti] = useState(iWon);

  useEffect(() => {
    if (!iWon) return;

    const timer = setTimeout(() => setConfetti(false), 4_000);

    return () => clearTimeout(timer);
  }, [iWon]);

  return (
    <>
      <div className="sn-ov" style={{ background: "rgba(14,7,38,.82)", borderRadius: 24 }}>
        <div
          className="panel"
          style={{
            width: 700,
            padding: "26px 30px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            animation: "slam .5s cubic-bezier(.3,1.5,.5,1) both",
            background: "rgba(28,14,77,.97)",
          }}
        >
          <div className="sn-banner" style={{ fontSize: 46, textAlign: "left" }}>
            {titleOf(winners, iWon, byId)}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
            {rows.map((row) => {
              const player = byId.get(row.memberId);

              return (
                <div key={row.memberId} className={`sn-rowf${row.pay > 0 ? " sn-w" : ""}`}>
                  <b className="dsp" style={{ fontSize: 26, width: 30, color: "var(--y)" }}>
                    {row.rank}
                  </b>
                  <PlayerAvatar
                    id={row.memberId}
                    name={player?.name ?? "?"}
                    size={34}
                    font={16}
                    style={{ background: slotColor(player?.slot ?? 0) }}
                  />
                  <b className="dsp" style={{ fontSize: 20, flex: 1, ...ellipsis }}>
                    {player?.name ?? "Joueur"}
                    {row.memberId === view.you ? " (toi)" : ""}
                  </b>
                  <Pips wins={row.wins} />
                  <span className="dsp" style={{ fontSize: 16, color: "var(--muted)", width: 46, textAlign: "right" }}>
                    ✕ {row.kills}
                  </span>
                  <b className="dsp" style={{ fontSize: 22, width: 96, textAlign: "right", color: row.pay > 0 ? "#3be07a" : "#9b8bd6" }}>
                    {row.pay > 0 ? `+${fmt(row.pay)}` : "0"}
                  </b>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 14, justifyContent: "flex-end", marginTop: 8 }}>
            <button className="btn btn-g keep" onClick={onBack}>
              Retour au salon
            </button>
            {!spectator && (
              <button className="btn btn-y" onClick={() => send({ type: "snake_again" })}>
                Rejouer
              </button>
            )}
          </div>
        </div>
      </div>
      {confetti && <Confetti pieces={BIG_CONFETTI} zIndex={60} />}
    </>
  );
}
