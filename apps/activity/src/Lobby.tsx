import { useEffect, useRef, useState } from "react";

import type { Connection } from "./socket.ts";
import { Avatar, Back, Coin, fmt } from "./ui.tsx";

const SEATS = 4;
const COUNT = 5;

export function Lobby({ connection, onCancel, onJoin }: { connection: Connection; onCancel: () => void; onJoin: () => void }) {
  const { hall, hallAt } = connection;
  // The server sends the time left once; the screen counts it down itself.
  const [, setNow] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setNow((n) => n + 1), 250);

    return () => clearInterval(timer);
  }, []);

  // The ring animation is configured once per countdown: re-deriving its delay on every render restarts it and jitters.
  const ring = useRef<number | null>(null);

  if (!hall) return null;

  const left = hall.launchInMs === null ? 0 : Math.max(0, hall.launchInMs - (Date.now() - hallAt));
  const done = hall.phase === "open" || (hall.phase === "launching" && left <= 0);
  if (hall.phase !== "launching") ring.current = null;
  else if (ring.current === null) ring.current = -(COUNT - left / 1_000);

  const count = Math.min(COUNT, Math.max(1, Math.ceil(left / 1_000)));
  const par = count % 2;
  const players = hall.members.slice(0, SEATS);
  const bench = hall.members.length - players.length;
  const voters = hall.members.filter((member) => member.vote !== null).length;
  const wallet = hall.members.find((member) => member.memberId === hall.you)?.wallet ?? 0;

  return (
    <>
      <div className="rays2" />
      <div style={{ position: "absolute", left: 28, top: 18, zIndex: 10 }}>
        <button className="btn btn-g sm" onClick={onCancel}>
          <Back />
          Annuler
        </button>
      </div>
      <div className="pill" style={{ position: "absolute", right: 28, top: 18, zIndex: 10 }}>
        <Coin />
        <span className="dsp" style={{ fontSize: 22 }}>{fmt(wallet)}</span>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 34, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, zIndex: 5 }}>
        <span className="tag" style={{ background: "var(--y)", color: "var(--ink)" }}>
          Majorité : {voters} vote{voters > 1 ? "s" : ""} sur {hall.members.length} · {hall.game === "roulette" ? `${hall.members.length} joueur${hall.members.length > 1 ? "s" : ""} à la roue` : hall.game === "slots" ? `${hall.members.length} joueur${hall.members.length > 1 ? "s" : ""} à la machine` : hall.game === "snake" ? `${hall.members.length} joueur${hall.members.length > 1 ? "s" : ""} dans l'arène (2 à 8)` : `${players.length} place${players.length > 1 ? "s" : ""} à la table${bench > 0 ? `, ${bench} en tribune` : ""}`}
        </span>
        <div className="logo" style={{ fontSize: 52, marginTop: 6 }}>{hall.game === "roulette" ? "ROULETTE" : hall.game === "slots" ? "MACHINE À SOUS" : hall.game === "snake" ? "SNAKE BATTLE" : "BLACKJACK"}</div>
      </div>
      <div style={{ position: "absolute", left: 510, top: 140, zIndex: 6 }}>
        <div className="ringwrap">
          <svg width="260" height="260" viewBox="0 0 260 260" aria-hidden="true">
            <circle cx="130" cy="130" r="110" fill="rgba(23,11,56,.55)" stroke="#170b38" strokeWidth="30" />
            <circle cx="130" cy="130" r="110" fill="none" stroke="#3a2490" strokeWidth="16" />
            {!done && (
              <circle
                className="rg0"
                cx="130"
                cy="130"
                r="110"
                fill="none"
                stroke="#ffcf3f"
                strokeWidth="16"
                strokeLinecap="round"
                strokeDasharray="691"
                style={{ animationDuration: `${COUNT}s`, animationDelay: `${ring.current ?? 0}s` }}
              />
            )}
            {done && <circle cx="130" cy="130" r="110" fill="none" stroke="#3be07a" strokeWidth="16" />}
          </svg>
          {!done && <div key={count} className={`num n${par}`} role="timer" aria-live="polite">{count}</div>}
          {done && <div className="num go" style={{ fontSize: 54, textAlign: "center", lineHeight: 0.95 }}>C'EST<br />PARTI !</div>}
        </div>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 420, display: "flex", justifyContent: "center", zIndex: 7, height: 60 }}>
        {done ? (
          <button className="btn btn-y" onClick={onJoin} style={{ animation: "popin .5s cubic-bezier(.3,1.7,.5,1) both" }}>{hall.game === "roulette" ? "REJOINDRE LA ROULETTE" : hall.game === "slots" ? "REJOINDRE LA MACHINE" : hall.game === "snake" ? "REJOINDRE L'ARÈNE" : "REJOINDRE LA TABLE"}</button>
        ) : (
          <div style={{ fontSize: 18, color: "var(--muted)", alignSelf: "center" }}>{hall.game === "roulette" ? "Astuce : rouge ou noir paie 1 pour 1, un numéro plein paie 35 pour 1." : hall.game === "slots" ? "Astuce : trois 7 paient 120 fois la mise et remportent la cagnotte." : hall.game === "snake" ? "Astuce : les bords sont ouverts, on ressort de l'autre côté. Espace utilise ton bonus." : "Astuce : doublez sur 10 ou 11 quand le croupier montre un petit chiffre."}</div>
        )}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 500, display: "flex", justifyContent: "center", gap: 22, zIndex: 6, padding: "0 20px" }}>
        {players.map((member, index) => (
          <div key={member.memberId} className={`slot${member.memberId === hall.you ? " me" : ""}`} style={{ animationDelay: `${(index * 0.12).toFixed(2)}s` }}>
            <span className="seatno">PLACE {index + 1}</span>
            <Avatar id={member.memberId} name={member.name} size={84} font={42} />
            <b className="dsp" style={{ fontSize: 24 }}>{member.name}{member.memberId === hall.you ? " (toi)" : ""}</b>
            <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 15, color: "var(--muted)" }}>
              <Coin size={18} stroke={3.5} inner={6} />
              {member.wallet === null ? "—" : fmt(member.wallet)}
            </span>
            <div className="chk" style={{ animationDelay: `${(0.7 + index * 0.35).toFixed(2)}s` }}>
              <svg width="22" height="22" viewBox="0 0 22 22" aria-label="Prêt">
                <path d="M4 11.500l5 5L18 6" fill="none" stroke="#170b38" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
