import { useEffect, useState } from "react";

import type { GameId } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { BackIcon, GearIcon, NextIcon } from "@/shared/ui/icons.tsx";
import { LevelBadge } from "@/shared/ui/level-badge.tsx";
import { outline } from "@/shared/ui/outline.ts";
import { Pill } from "@/shared/ui/wallet-pill.tsx";
import { GameCard } from "./game-card.tsx";
import { GAMES, PER_PAGE } from "./games.ts";
import { LaunchBanner, OpenGameBar, useAutoLobby } from "./launch-banner.tsx";
import { MemberList } from "./member-list.tsx";

type HomeProps = Readonly<{
  connection: Connection;
  onLobby: () => void;
  onProfile: () => void;
  onSettings: () => void;
  onNews: () => void;
  /** Back to the menu that chooses between the casino and Adventure. */
  onMenu: () => void;
  /** Opens a game for this player alone, without the vote. */
  onSolo: (game: GameId) => void;
  /** Follows the game read-only; `memberId` picks the player to follow. */
  onWatch: (memberId?: string) => void;
}>;

function Logo() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
        <circle cx="23" cy="23" r="20" fill="#ffcf3f" stroke="#170b38" strokeWidth="4" />
        <circle cx="23" cy="23" r="12" fill="none" stroke="#c98a00" strokeWidth="4" strokeDasharray="5 4" />
        <path
          d="M23 14l2.800 6 6.200.6-4.700 4.200 1.400 6.200-5.700-3.300-5.700 3.300 1.400-6.200-4.700-4.200 6.200-.6z"
          fill="#ff4f8b"
          stroke="#170b38"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
      <div className="logo" style={{ fontSize: 36 }}>
        SAKUTINA
      </div>
    </div>
  );
}

export function Home({ connection, onLobby, onProfile, onSettings, onNews, onMenu, onSolo, onWatch }: HomeProps) {
  const { hall, send } = connection;
  const [page, setPage] = useState(0);
  const [dir, setDir] = useState(1);
  const [tick, setTick] = useState(0);
  const [banner, setBanner] = useState(false);
  const launched = hall !== null && hall.phase !== "voting";
  const launching = hall?.phase === "launching";

  useEffect(() => {
    setBanner(launching);
  }, [launching]);

  useAutoLobby(launching, onLobby);

  if (!hall) return null;

  const me = hall.members.find((member) => member.memberId === hall.you);
  const alone = hall.members.length <= 1;
  const myVote = me?.vote ?? null;
  const votesFor = (game: GameId) => hall.members.filter((member) => member.vote === game);
  const best = Math.max(0, ...GAMES.flatMap((game) => (game.id ? [votesFor(game.id).length] : [])));
  const gameTitle = GAMES.find((game) => game.id === hall.game)?.title ?? "";
  const pages = Math.ceil(GAMES.length / PER_PAGE);
  const shown = GAMES.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);

  const go = (delta: number) => {
    const next = Math.max(0, Math.min(pages - 1, page + delta));

    if (next === page) return;

    setDir(delta);
    setPage(next);
    setTick((n) => n + 1);
  };

  return (
    <>
      <div className="cone a" />
      <div className="cone b" />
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
        <Logo />
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button className="btn btn-g sm" onClick={onMenu}>
            Accueil
          </button>
          {hall.level && <LevelBadge level={hall.level.level} into={hall.level.into} needed={hall.level.needed} />}
          <Pill value={me?.wallet == null ? "—" : fmt(me.wallet)} />
          <button className="btn btn-v sm" onClick={onProfile} aria-label="Ma tenue et mes cosmétiques">
            Ma tenue
          </button>
          <button className="btn btn-g sm" onClick={onNews} aria-label="Quoi de neuf ?">
            Nouveautés
          </button>
          <button className="btn btn-g sm" style={{ width: 52, padding: 0 }} onClick={onSettings} aria-label="Réglages" title="Réglages">
            <GearIcon />
          </button>
        </div>
      </div>

      <MemberList hall={hall} onWatch={onWatch} />

      <div
        style={{
          position: "absolute",
          left: 344,
          right: 28,
          top: 88,
          zIndex: 10,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        {pages > 1 && (
          <div style={{ position: "absolute", right: 0, top: 2, display: "flex", alignItems: "center", gap: 12 }}>
            <button
              className="btn btn-g sm"
              style={{ width: 44, padding: 0 }}
              onClick={() => go(-1)}
              disabled={page === 0}
              aria-label="Page précédente"
            >
              <BackIcon />
            </button>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }} role="status" aria-label={`Page ${page + 1} sur ${pages}`}>
              {Array.from({ length: pages }, (_, index) => (
                <i key={index} className={`pdot${index === page ? " on" : ""}`} />
              ))}
            </div>
            <button
              className="btn btn-g sm"
              style={{ width: 44, padding: 0 }}
              onClick={() => go(1)}
              disabled={page >= pages - 1}
              aria-label="Page suivante"
            >
              <NextIcon />
            </button>
          </div>
        )}
        <div className="dsp" style={{ fontSize: 46, lineHeight: 1, ...outline(9), textShadow: "0 6px 0 var(--ink)" }}>
          Qu'est-ce qu'on joue ?
        </div>
        <div style={{ marginTop: 10, fontSize: 18, color: "var(--muted)" }}>
          {alone ? "Seul dans le salon : choisissez un jeu pour le lancer." : "Votez : la majorité lance la partie pour tout le salon."}
        </div>
        <div
          className={`${dir > 0 ? "gN" : "gP"}${tick % 2}`}
          style={{ display: "flex", gap: 28, marginTop: 30, alignItems: "flex-start", justifyContent: "center", width: 842 }}
        >
          {shown.map((game) => {
            const mine = game.id !== null && myVote === game.id;

            return (
              <GameCard
                key={game.title}
                game={game}
                voters={game.id ? votesFor(game.id) : []}
                voted={mine}
                launched={launched}
                alone={alone}
                onVote={() => send(mine ? { type: "unvote" } : { type: "vote", game: game.id! })}
                onSolo={onSolo}
              />
            );
          })}
        </div>
        <div style={{ marginTop: 34, width: 870, display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "flex", gap: 6, flex: 1 }}>
            {Array.from({ length: Math.max(hall.members.length, 1) }, (_, index) => (
              <div key={index} className={`seg${index < best ? " on" : ""}`} />
            ))}
          </div>
          <div className="dsp" style={{ fontSize: 22, minWidth: 170, textAlign: "right" }}>
            {best} / {hall.members.length} · il en faut {hall.need}
          </div>
        </div>
      </div>

      {banner && <LaunchBanner hall={hall} gameTitle={gameTitle} send={send} onLobby={onLobby} />}
      {hall.phase === "open" && <OpenGameBar hall={hall} gameTitle={gameTitle} onLobby={onLobby} onWatch={onWatch} />}
    </>
  );
}
