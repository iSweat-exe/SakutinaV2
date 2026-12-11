import { useEffect } from "react";

import type { Connection } from "@/shared/net/socket.ts";
import type { HallView } from "@sakutina/activity-protocol";
import { outline } from "@/shared/ui/outline.ts";

/** The majority banner: it shows while the countdown runs, whether this player saw the vote or arrived late. */
export function LaunchBanner({
  hall,
  gameTitle,
  send,
  onLobby,
}: {
  hall: HallView;
  gameTitle: string;
  send: Connection["send"];
  onLobby: () => void;
}) {
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 40, display: "grid", placeItems: "center", background: "rgba(18,10,43,.62)" }}>
      <div className="burst" />
      <div
        className="panel goban"
        style={{ padding: "30px 44px", display: "flex", flexDirection: "column", alignItems: "center", gap: 18, background: "#2d1a6e" }}
      >
        <div className="dsp" style={{ fontSize: 54, lineHeight: 1, color: "var(--y)", ...outline(10), textShadow: "0 6px 0 var(--ink)" }}>
          ON Y VA !
        </div>
        <div style={{ fontSize: 20 }}>
          Majorité atteinte pour <b className="dsp">{gameTitle}</b>. Les places sont attribuées…
        </div>
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          <button className="btn btn-y lg" onClick={onLobby}>
            LANCER LE LOBBY
          </button>
          {hall.phase === "launching" && (
            <button className="btn btn-g sm" onClick={() => send({ type: "unvote" })}>
              Changer mon vote
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Shown once the game is open: join it, or follow the players. */
export function OpenGameBar({
  hall,
  gameTitle,
  onLobby,
  onWatch,
}: {
  hall: HallView;
  gameTitle: string;
  onLobby: () => void;
  onWatch: (memberId?: string) => void;
}) {
  return (
    <div
      className="panel"
      style={{
        position: "absolute",
        left: 540,
        top: 600,
        zIndex: 12,
        padding: "12px 20px",
        display: "flex",
        alignItems: "center",
        gap: 16,
        background: "#2d1a6e",
      }}
    >
      <div className="dsp" style={{ fontSize: 22 }}>
        Une partie de {gameTitle} est en cours
      </div>
      <button className="btn btn-y sm" onClick={onLobby}>
        REJOINDRE
      </button>
      {hall.members.some((member) => member.playing) && (
        <button className="btn btn-g sm" onClick={() => onWatch()}>
          REGARDER
        </button>
      )}
    </div>
  );
}

/** Nobody has to click: the banner stays a moment, then everyone goes to the lobby together. */
export function useAutoLobby(active: boolean, onLobby: () => void): void {
  useEffect(() => {
    if (!active) return;

    const timer = setTimeout(onLobby, 1_600);

    return () => clearTimeout(timer);
  }, [active, onLobby]);
}
