import { useEffect, useState } from "react";

import type { Outcome, RankingEntry } from "@sakutina/activity-protocol";
import { Avatar, Back, Coin, Tag, fmt } from "./ui.tsx";

/** What the last settled round looked like for this player: the table moves on, this screen keeps it. */
export type RoundResult = Readonly<{ round: number; outcome: Outcome | null; net: number; walletAfter: number; level: { level: number; into: number; needed: number } | null }>;

const HEADLINES: Readonly<Record<Outcome, string>> = { blackjack: "BLACKJACK !", win: "GAGNÉ !", push: "ÉGALITÉ", lose: "PERDU" };
const CONFETTI_COLORS = ["#ffcf3f", "#ff4f8b", "#3fd8ff", "#8b4dff", "#ffffff"];
const pseudo = (i: number) => {
  const x = Math.sin(i * 77.3 + 1.9) * 10_000;

  return x - Math.floor(x);
};
const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: Math.round(pseudo(i) * 100),
  delay: (pseudo(i + 40) * 4).toFixed(2),
  dur: (3.5 + pseudo(i + 9) * 2.5).toFixed(2),
  color: CONFETTI_COLORS[i % 5]!,
  w: 8 + Math.round(pseudo(i + 3) * 7),
  h: 12 + Math.round(pseudo(i + 5) * 9),
  dx: Math.round((pseudo(i + 21) - 0.5) * 160),
}));

export function Results({ result, ranking, you, wallet, onLounge, onNext }: { result: RoundResult | null; ranking: readonly RankingEntry[]; you: string; wallet: number; onLounge: () => void; onNext: () => void }) {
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
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1 }}>
        {won && CONFETTI.map((piece, index) => (
          <i key={index} className="cf2" style={{ left: `${piece.left}%`, animationDelay: `${piece.delay}s`, animationDuration: `${piece.dur}s`, background: piece.color, width: piece.w, height: piece.h, ["--dx" as string]: `${piece.dx}px` }} />
        ))}
      </div>
      <div style={{ position: "absolute", left: 28, right: 28, top: 18, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="logo" style={{ fontSize: 34 }}>BLACKJACK</div>
          <Tag>Manche {result?.round ?? "—"} terminée</Tag>
        </div>
        <div className="pill">
          <Coin />
          <span className="dsp" style={{ fontSize: 22 }}>{fmt(wallet)}</span>
        </div>
      </div>

      <div style={{ position: "absolute", left: 44, top: 88, zIndex: 10, display: "flex", flexDirection: "column", gap: 22 }}>
        <div className="hero" style={won ? undefined : { background: "linear-gradient(180deg,#e7defd,#b79bff)" }}>
          <div className="burstbg" />
          <span className="dsp" style={{ position: "relative", fontSize: 26, letterSpacing: ".08em" }}>{outcome ? HEADLINES[outcome] : "MANCHE TERMINÉE"}</span>
          <div className="herobig">{net > 0 ? "+" : net < 0 ? "−" : ""}{fmt(Math.abs(shownNet))}</div>
          <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 8, fontSize: 18 }}>
            Portefeuille <b className="dsp" style={{ fontSize: 22 }}>{fmt((result?.walletAfter ?? wallet) - net)}</b> → <b className="dsp" style={{ fontSize: 22 }}>{fmt((result?.walletAfter ?? wallet) - net + shownNet)}</b>
          </div>
        </div>
        {level && (
          <div className="panel" style={{ width: 420, padding: "18px 22px", display: "flex", flexDirection: "column", gap: 12, animation: "rowIn .6s .5s cubic-bezier(.3,1.5,.5,1) both" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div className="dsp" style={{ fontSize: 22, background: "var(--c)", color: "var(--ink)", border: "3px solid var(--ink)", borderRadius: 12, padding: "4px 9px", boxShadow: "0 3px 0 var(--ink)", whiteSpace: "nowrap" }}>Niv {level.level}</div>
                <span style={{ fontSize: 16, color: "var(--muted)", whiteSpace: "nowrap" }}>niveau {level.level + 1} :</span>
              </div>
              <b className="dsp" style={{ fontSize: 24, color: "var(--c)", whiteSpace: "nowrap" }}>{fmt(level.into)} / {fmt(level.needed)} XP</b>
            </div>
            <div className="bar"><i style={{ width: `${Math.round((level.into / Math.max(1, level.needed)) * 100)}%`, background: "var(--c)" }} /></div>
          </div>
        )}
      </div>

      <div className="panel" style={{ position: "absolute", left: 500, top: 88, width: 736, height: 520, zIndex: 10, padding: "22px 24px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "0 6px" }}>
          <div className="dsp" style={{ fontSize: 30 }}>Classement de la soirée</div>
          <span style={{ fontSize: 16, color: "var(--muted)" }}>gains cumulés à cette table</span>
        </div>
        {rows.map((row, index) => {
          const value = Math.round(row.net * e);
          const positive = row.net >= 0;

          return (
            <div key={row.memberId} className={`lrow${row.memberId === you ? " me" : ""}`} style={{ animationDelay: `${(0.4 + index * 0.12).toFixed(2)}s` }}>
              <div className={`rank r${index + 1}`}>{index + 1}</div>
              <Avatar id={row.memberId} name={row.name} size={52} font={24} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                <b className="dsp" style={{ fontSize: 22, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row.name}{row.memberId === you ? " (toi)" : ""}</b>
                <div className="bar"><i style={{ width: `${Math.max(4, Math.round((Math.abs(row.net) / max) * 100 * e))}%`, background: positive ? "#ffcf3f" : "#ff4f8b" }} /></div>
              </div>
              <b className="dsp" style={{ fontSize: 30, textAlign: "right", color: positive ? "#ffcf3f" : "#ff9cc0" }}>{value > 0 ? "+" : value < 0 ? "−" : ""}{fmt(Math.abs(value))}</b>
            </div>
          );
        })}
        {rows.length === 0 && <div style={{ fontSize: 18, color: "var(--muted)", padding: "0 6px" }}>Personne n'a encore joué à cette table.</div>}
      </div>

      <div style={{ position: "absolute", left: 500, right: 44, top: 632, zIndex: 10, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <button className="btn btn-g" onClick={onLounge}>
          <Back />
          Retour au salon
        </button>
        <button className="btn btn-y lg" onClick={onNext}>RETOUR À LA TABLE</button>
      </div>
    </>
  );
}
