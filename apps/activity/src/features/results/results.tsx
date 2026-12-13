import { useEffect, useState } from "react";

import { PlayerName } from "@/shared/ui/dev-name.tsx";
import type { LevelView, Outcome, RankingEntry } from "@sakutina/activity-protocol";
import { RESULTS_CONFETTI } from "@/shared/lib/confetti.ts";
import { fmt, signed } from "@/shared/lib/format.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { BackButton } from "@/shared/ui/back-button.tsx";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { LevelTag } from "@/shared/ui/level-badge.tsx";
import { Tag } from "@/shared/ui/tag.tsx";
import { Pill } from "@/shared/ui/wallet-pill.tsx";

/** What the last settled round looked like for this player: the table moves on, this screen keeps it. */
export type RoundResult = Readonly<{ round: number; outcome: Outcome | null; net: number; walletAfter: number; level: LevelView | null }>;

const HEADLINES: Readonly<Record<Outcome, string>> = { blackjack: "BLACKJACK !", win: "GAGNÉ !", push: "ÉGALITÉ", lose: "PERDU" };

export function Results({
  result,
  ranking,
  you,
  wallet,
  onLounge,
  onNext,
}: {
  result: RoundResult | null;
  ranking: readonly RankingEntry[];
  you: string;
  wallet: number;
  onLounge: () => void;
  onNext: () => void;
}) {
  // Everything counts up from zero, like the design: gains, wallet and bars settle together.
  const [t, setT] = useState(0);

  useEffect(() => {
    let step = 0;
    const start = setTimeout(function tick() {
      step += 1;
      setT(Math.min(1, step / 28));

      if (step < 28) setTimeout(tick, 32);
    }, 700);

    return () => clearTimeout(start);
  }, []);

  const e = 1 - Math.pow(1 - t, 3);
  const outcome = result?.outcome ?? null;
  const net = result?.net ?? 0;
  const won = net > 0;
  const shownNet = Math.round(net * e);
  const rows = ranking.slice(0, 5);
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.net)));
  const level = result?.level ?? null;

  return (
    <>
      {won && <Confetti pieces={RESULTS_CONFETTI} variant="cf2" zIndex={1} />}
      <div
        style={{
          position: "absolute",
          left: 28,
          right: 28,
          top: 18,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          zIndex: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="logo" style={{ fontSize: 34 }}>
            BLACKJACK
          </div>
          <Tag>Manche {result?.round ?? "—"} terminée</Tag>
        </div>
        <Pill value={wallet} />
      </div>

      <div style={{ position: "absolute", left: 44, top: 88, zIndex: 10, display: "flex", flexDirection: "column", gap: 22 }}>
        <div className="hero" style={won ? undefined : { background: "linear-gradient(180deg,#e7defd,#b79bff)" }}>
          <div className="burstbg" />
          <span className="dsp" style={{ position: "relative", fontSize: 26, letterSpacing: ".08em" }}>
            {outcome ? HEADLINES[outcome] : "MANCHE TERMINÉE"}
          </span>
          <div className="herobig">{signed(shownNet)}</div>
          <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 8, fontSize: 18 }}>
            Portefeuille{" "}
            <b className="dsp" style={{ fontSize: 22 }}>
              {fmt((result?.walletAfter ?? wallet) - net)}
            </b>{" "}
            →{" "}
            <b className="dsp" style={{ fontSize: 22 }}>
              {fmt((result?.walletAfter ?? wallet) - net + shownNet)}
            </b>
          </div>
        </div>
        {level && (
          <div
            className="panel"
            style={{
              width: 420,
              padding: "18px 22px",
              display: "flex",
              flexDirection: "column",
              gap: 12,
              animation: "rowIn .6s .5s cubic-bezier(.3,1.5,.5,1) both",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <LevelTag level={level.level} size={22} />
                <span style={{ fontSize: 16, color: "var(--muted)", whiteSpace: "nowrap" }}>niveau {level.level + 1} :</span>
              </div>
              <b className="dsp" style={{ fontSize: 24, color: "var(--c)", whiteSpace: "nowrap" }}>
                {fmt(level.into)} / {fmt(level.needed)} XP
              </b>
            </div>
            <div className="bar">
              <i style={{ width: `${Math.round((level.into / Math.max(1, level.needed)) * 100)}%`, background: "var(--c)" }} />
            </div>
          </div>
        )}
      </div>

      <div
        className="panel"
        style={{
          position: "absolute",
          left: 500,
          top: 88,
          width: 736,
          height: 520,
          zIndex: 10,
          padding: "22px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "0 6px" }}>
          <div className="dsp" style={{ fontSize: 30 }}>
            Classement de la soirée
          </div>
          <span style={{ fontSize: 16, color: "var(--muted)" }}>gains cumulés à cette table</span>
        </div>
        {rows.map((row, index) => {
          const value = Math.round(row.net * e);
          const positive = row.net >= 0;

          return (
            <div
              key={row.memberId}
              className={`lrow${row.memberId === you ? " me" : ""}`}
              style={{ animationDelay: `${(0.4 + index * 0.12).toFixed(2)}s` }}
            >
              <div className={`rank r${index + 1}`}>{index + 1}</div>
              <PlayerAvatar id={row.memberId} name={row.name} size={52} font={24} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                <b className="dsp" style={{ fontSize: 22, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  <PlayerName id={row.memberId} name={row.name} />
                  {row.memberId === you ? " (toi)" : ""}
                </b>
                <div className="bar">
                  <i
                    style={{
                      width: `${Math.max(4, Math.round((Math.abs(row.net) / max) * 100 * e))}%`,
                      background: positive ? "#ffcf3f" : "#ff4f8b",
                    }}
                  />
                </div>
              </div>
              <b className="dsp" style={{ fontSize: 30, textAlign: "right", color: positive ? "#ffcf3f" : "#ff9cc0" }}>
                {signed(value)}
              </b>
            </div>
          );
        })}
        {rows.length === 0 && (
          <div style={{ fontSize: 18, color: "var(--muted)", padding: "0 6px" }}>Personne n'a encore joué à cette table.</div>
        )}
      </div>

      <div
        style={{
          position: "absolute",
          left: 500,
          right: 44,
          top: 632,
          zIndex: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <BackButton onClick={onLounge} label="Retour au salon" keep={false} size="md" />
        <button className="btn btn-y lg" onClick={onNext}>
          RETOUR À LA TABLE
        </button>
      </div>
    </>
  );
}
