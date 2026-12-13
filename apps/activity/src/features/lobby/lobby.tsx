import { useRef } from "react";

import { PlayerName } from "@/shared/ui/dev-name.tsx";
import { fmt } from "@/shared/lib/format.ts";
import { useTick } from "@/shared/hooks/use-tick.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { BackButton } from "@/shared/ui/back-button.tsx";
import { CoinAmount } from "@/shared/ui/coin.tsx";
import { Pill } from "@/shared/ui/wallet-pill.tsx";
import { copyOf } from "./lobby-copy.ts";

const SEATS = 4;
const COUNT = 5;

export function Lobby({ connection, onCancel, onJoin }: { connection: Connection; onCancel: () => void; onJoin: () => void }) {
  const { hall, hallAt } = connection;
  // The server sends the time left once; the screen counts it down itself.
  useTick();

  // The ring animation is configured once per countdown: re-deriving its delay on every render restarts it and jitters.
  const ring = useRef<number | null>(null);

  if (!hall) return null;

  const left = hall.launchInMs === null ? 0 : Math.max(0, hall.launchInMs - (Date.now() - hallAt));
  const done = hall.phase === "open" || (hall.phase === "launching" && left <= 0);
  if (hall.phase !== "launching") ring.current = null;
  else if (ring.current === null) ring.current = -(COUNT - left / 1_000);

  const count = Math.min(COUNT, Math.max(1, Math.ceil(left / 1_000)));
  const par = count % 2;
  const copy = copyOf(hall.game);
  const players = hall.members.slice(0, SEATS);
  const bench = hall.members.length - players.length;
  const voters = hall.members.filter((member) => member.vote !== null).length;
  const wallet = hall.members.find((member) => member.memberId === hall.you)?.wallet ?? 0;

  return (
    <>
      <div className="rays2" />
      <div style={{ position: "absolute", left: 28, top: 18, zIndex: 10 }}>
        <BackButton onClick={onCancel} label="Annuler" keep={false} />
      </div>
      <div style={{ position: "absolute", right: 28, top: 18, zIndex: 10 }}>
        <Pill value={wallet} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 34,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 6,
          zIndex: 5,
        }}
      >
        <span className="tag" style={{ background: "var(--y)", color: "var(--ink)" }}>
          Majorité : {voters} vote{voters > 1 ? "s" : ""} sur {hall.members.length} ·{" "}
          {copy.room(hall.members.length, players.length, bench)}
        </span>
        <div className="logo" style={{ fontSize: 52, marginTop: 6 }}>
          {copy.title}
        </div>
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
          {!done && (
            <div key={count} className={`num n${par}`} role="timer" aria-live="polite">
              {count}
            </div>
          )}
          {done && (
            <div className="num go" style={{ fontSize: 54, textAlign: "center", lineHeight: 0.95 }}>
              C'EST
              <br />
              PARTI !
            </div>
          )}
        </div>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 420, display: "flex", justifyContent: "center", zIndex: 7, height: 60 }}>
        {done ? (
          <button className="btn btn-y" onClick={onJoin} style={{ animation: "popin .5s cubic-bezier(.3,1.7,.5,1) both" }}>
            {copy.join}
          </button>
        ) : (
          <div style={{ fontSize: 18, color: "var(--muted)", alignSelf: "center" }}>{copy.tip}</div>
        )}
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 500,
          display: "flex",
          justifyContent: "center",
          gap: 22,
          zIndex: 6,
          padding: "0 20px",
        }}
      >
        {players.map((member, index) => (
          <div
            key={member.memberId}
            className={`slot${member.memberId === hall.you ? " me" : ""}`}
            style={{ animationDelay: `${(index * 0.12).toFixed(2)}s` }}
          >
            <span className="seatno">PLACE {index + 1}</span>
            <PlayerAvatar id={member.memberId} name={member.name} size={84} font={42} />
            <b className="dsp slotname">
              <span className="slotname-text">
                <PlayerName id={member.memberId} name={member.name} />
              </span>
              {member.memberId === hall.you && <small>(toi)</small>}
            </b>
            <CoinAmount style={{ fontSize: 15, color: "var(--muted)" }}>{member.wallet === null ? "—" : fmt(member.wallet)}</CoinAmount>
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
