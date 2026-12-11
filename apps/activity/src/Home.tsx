import { useEffect, useState } from "react";

import type { GameId, HallView } from "@sakutina/activity-protocol";
import type { Connection } from "./socket.ts";
import { Avatar, Back, Coin, LevelBadge, fmt, percentOf } from "./ui.tsx";

type GameCard = Readonly<{ id: GameId | null; title: string; sub: string; bg: string; rot: number; mt: number; art: "bj" | "roul" | "slot" | "poker" | "dice" | "snake"; fresh?: boolean; hint?: string }>;

const GAMES: readonly GameCard[] = [
  { id: "blackjack", title: "Blackjack", sub: "Battez le croupier à 21", bg: "#14b88a", rot: -3, mt: 12, art: "bj" },
  { id: "roulette", title: "Roulette", sub: "Rouge, noir ou numéro plein", bg: "#ff4f8b", rot: 0, mt: 0, art: "roul" },
  { id: "slots", title: "Machine à sous", sub: "Trois 7 et c'est le jackpot", bg: "#8b4dff", rot: 3, mt: 12, art: "slot" },
  { id: "snake", title: "Snake Battle", sub: "Le dernier serpent en vie gagne", bg: "#ffcf3f", rot: -3, mt: 12, art: "snake", fresh: true, hint: "2 à 8 joueurs" },
  { id: null, title: "Poker", sub: "Texas Hold'em entre amis", bg: "#3fd8ff", rot: -3, mt: 12, art: "poker" },
  { id: null, title: "Dés", sub: "Pariez sur le prochain lancer", bg: "#ffb36b", rot: 0, mt: 0, art: "dice" },
];

const PER_PAGE = 3;

function Art({ kind }: { kind: GameCard["art"] }) {
  switch (kind) {
    case "bj":
      return (
        <div style={{ position: "relative", width: 200, height: 160, display: "grid", placeItems: "center" }}>
          <div className="pc l"><b>A</b><span>♠</span></div>
          <div className="pc r"><b>K</b><span>♥</span></div>
        </div>
      );
    case "roul":
      return <div className="wheel" />;
    case "slot":
      return (
        <div className="reels">
          <div className="reel">7</div>
          <div className="reel">7</div>
          <div className="reel" style={{ color: "#170b38" }}>★</div>
        </div>
      );
    case "poker":
      return (
        <div style={{ position: "relative", width: 170, height: 150 }}>
          {[
            { left: 10, top: 56, c: "#8b4dff" },
            { left: 64, top: 18, c: "#ff4f8b" },
            { left: 46, top: 62, c: "#ffcf3f" },
          ].map((chip) => (
            <span key={chip.c} className="chipd" style={{ position: "absolute", left: chip.left, top: chip.top, width: 88, height: 88, background: `repeating-conic-gradient(#fff 0 15deg,${chip.c} 15deg 30deg)` }}>
              <i style={{ background: chip.c }} />
            </span>
          ))}
        </div>
      );
    case "snake":
      return (
        <svg width="200" height="160" viewBox="0 0 200 160" aria-hidden="true">
          <g stroke="#170b38" strokeWidth="4" strokeLinejoin="round">
            {[[14, 30, "#e05a9c"], [42, 30, "#ff7eb6"], [70, 30, "#e05a9c"], [70, 58, "#ff7eb6"], [98, 58, "#e05a9c"]].map(([x, y, fill]) => <rect key={`${x}-${y}`} x={x} y={y} width="28" height="28" rx="9" fill={fill as string} />)}
            <rect x="126" y="58" width="30" height="28" rx="11" fill="#ff7eb6" />
            {[[172, 100, "#2fb6dc"], [144, 100, "#3fd8ff"], [116, 100, "#2fb6dc"]].map(([x, y, fill]) => <rect key={`${x}-${y}`} x={x} y={y} width="28" height="28" rx="9" fill={fill as string} />)}
            <rect x="88" y="100" width="28" height="28" rx="11" fill="#3fd8ff" />
          </g>
          <g fill="#fff" stroke="#170b38" strokeWidth="2.5">
            <circle cx="147" cy="66" r="4.5" />
            <circle cx="147" cy="78" r="4.5" />
            <circle cx="95" cy="108" r="4.5" />
            <circle cx="95" cy="120" r="4.5" />
          </g>
          <circle cx="168" cy="46" r="12" fill="#ff3b5c" stroke="#170b38" strokeWidth="4" />
          <path d="M168 34c0-6 4-9 8-9 0 5-3 8-8 9z" fill="#3be07a" stroke="#170b38" strokeWidth="3" strokeLinejoin="round" />
        </svg>
      );
    case "dice":
      return (
        <div style={{ position: "relative", width: 180, height: 150 }}>
          <div className="die" style={{ left: 8, top: 30, transform: "rotate(-14deg)" }} />
          <div className="die d5" style={{ left: 88, top: 44, transform: "rotate(12deg)" }} />
        </div>
      );
  }
}

type HomeProps = Readonly<{
  connection: Connection;
  onLobby: () => void;
  onProfile: () => void;
  onSettings: () => void;
  /** Opens a game for this player alone, without the vote. */
  onSolo: (game: GameId) => void;
  /** Follows the game read-only; `memberId` picks the player to follow. */
  onWatch: (memberId?: string) => void;
}>;

export function Home({ connection, onLobby, onProfile, onSettings, onSolo, onWatch }: HomeProps) {
  const { hall, send } = connection;
  const [page, setPage] = useState(0);
  const [dir, setDir] = useState(1);
  const [tick, setTick] = useState(0);
  const [banner, setBanner] = useState(false);
  const launched = hall !== null && hall.phase !== "voting";
  const launching = hall?.phase === "launching";

  // The banner of the majority shows while the countdown runs, whether this player saw the vote or arrived late.
  useEffect(() => {
    setBanner(launching);
  }, [launching]);

  if (!hall) return null;

  const myVote = hall.members.find((member) => member.memberId === hall.you)?.vote ?? null;
  const votesFor = (game: GameId) => hall.members.filter((member) => member.vote === game);
  const best = Math.max(0, ...GAMES.flatMap((game) => (game.id ? [votesFor(game.id).length] : [])));
  const launchedTitle = GAMES.find((game) => game.id === hall.game)?.title ?? "";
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
      <div style={{ position: "absolute", left: 28, right: 28, top: 18, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
            <circle cx="23" cy="23" r="20" fill="#ffcf3f" stroke="#170b38" strokeWidth="4" />
            <circle cx="23" cy="23" r="12" fill="none" stroke="#c98a00" strokeWidth="4" strokeDasharray="5 4" />
            <path d="M23 14l2.800 6 6.200.6-4.700 4.200 1.400 6.200-5.700-3.300-5.700 3.300 1.400-6.200-4.700-4.200 6.200-.6z" fill="#ff4f8b" stroke="#170b38" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          <div className="logo" style={{ fontSize: 36 }}>SAKUTINA</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {hall.level && <LevelBadge level={hall.level.level} percent={percentOf(hall.level)} />}
          <WalletOf hall={hall} />
          <button className="btn btn-v sm" onClick={onProfile} aria-label="Ma tenue et mes cosmétiques">Ma tenue</button>
          <button className="btn btn-g sm" onClick={onSettings} aria-label="Réglages">Réglages</button>
        </div>
      </div>

      <div className="panel" style={{ position: "absolute", left: 28, top: 86, width: 292, height: 610, padding: "18px 16px", zIndex: 10, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px" }}>
          <div className="dsp" style={{ fontSize: 24 }}>Dans le salon</div>
          <span className="tag" style={{ background: "#3be07a", color: "var(--ink)" }}>{hall.members.length} connecté{hall.members.length > 1 ? "s" : ""}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minHeight: 0, overflow: "hidden" }}>
          {hall.members.map((member) => (
            <div key={member.memberId} className={`prow${member.memberId === hall.you ? " me" : ""}`}>
              <Avatar id={member.memberId} name={member.name} size={44} font={20} />
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                <b className="dsp" style={{ fontSize: 18, lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {member.name}{member.memberId === hall.you ? " (toi)" : ""}
                </b>
                <span style={{ fontSize: 13, color: "var(--muted)", display: "flex", alignItems: "center", gap: 4 }}>
                  <Coin size={18} stroke={3.5} inner={6} />
                  {member.wallet === null ? "—" : fmt(member.wallet)}
                </span>
              </div>
              {member.playing && hall.phase === "open" ? (
                member.memberId === hall.you ? (
                  <span className="tag" style={{ background: "#3be07a", color: "var(--ink)" }}>en jeu</span>
                ) : (
                  <button className="btn btn-v sm" style={{ height: 36, fontSize: 15, padding: "0 12px" }} onClick={() => onWatch(member.memberId)} aria-label={`Regarder ${member.name}`}>
                    REGARDER
                  </button>
                )
              ) : member.spectating ? (
                <span style={{ fontSize: 13, color: "var(--muted)" }}>regarde</span>
              ) : member.vote ? (
                <span className="tag" style={{ background: "var(--y)", color: "var(--ink)", animation: "popin .4s cubic-bezier(.3,1.7,.5,1)" }}>{GAMES.find((game) => game.id === member.vote)?.title}</span>
              ) : (
                <span style={{ fontSize: 13, color: "var(--muted)" }}>hésite…</span>
              )}
            </div>
          ))}
        </div>
      </div>

      <div style={{ position: "absolute", left: 344, right: 28, top: 88, zIndex: 10, display: "flex", flexDirection: "column", alignItems: "center" }}>
        {pages > 1 && (
          <div style={{ position: "absolute", right: 0, top: 2, display: "flex", alignItems: "center", gap: 12 }}>
            <button className="btn btn-g sm" style={{ width: 44, padding: 0 }} onClick={() => go(-1)} disabled={page === 0} aria-label="Page précédente">
              <Back />
            </button>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }} role="status" aria-label={`Page ${page + 1} sur ${pages}`}>
              {Array.from({ length: pages }, (_, index) => <i key={index} className={`pdot${index === page ? " on" : ""}`} />)}
            </div>
            <button className="btn btn-g sm" style={{ width: 44, padding: 0 }} onClick={() => go(1)} disabled={page >= pages - 1} aria-label="Page suivante">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2l6 6-6 6" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        )}
        <div className="dsp" style={{ fontSize: 46, lineHeight: 1, WebkitTextStroke: "9px var(--ink)", paintOrder: "stroke fill", textShadow: "0 6px 0 var(--ink)" }}>Qu'est-ce qu'on joue ?</div>
        <div style={{ marginTop: 10, fontSize: 18, color: "var(--muted)" }}>Votez : la majorité lance la partie pour tout le salon.</div>
        <div className={`${dir > 0 ? "gN" : "gP"}${tick % 2}`} style={{ display: "flex", gap: 28, marginTop: 30, alignItems: "flex-start", justifyContent: "center", width: 842 }}>
          {shown.map((game) => {
            const ok = game.id !== null;
            const mine = ok && myVote === game.id;
            const voters = game.id ? votesFor(game.id) : [];

            return (
              <div key={game.title} className={`gcard ${ok ? `ok${mine ? " voted" : ""}` : "lock"}`} style={{ transform: `rotate(${game.rot}deg)`, marginTop: game.mt }}>
                {!ok && <div className="ribbon">BIENTÔT</div>}
                {ok && game.fresh && <div className="ribbon" style={{ background: "var(--c)" }}>NOUVEAU</div>}
                <div className="art" style={{ background: game.bg }}>
                  <Art kind={game.art} />
                  {ok && <div className="shine" />}
                </div>
                <div style={{ padding: "14px 18px 0", display: "flex", flexDirection: "column", gap: 2 }}>
                  <div className="dsp" style={{ fontSize: 30, lineHeight: 1.05 }}>{game.title}</div>
                  <div style={{ fontSize: 15, color: "var(--muted)" }}>{game.sub}</div>
                </div>
                <div style={{ marginTop: "auto", padding: "0 18px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
                  <div className="vrow" aria-label={`Votes pour ${game.title}`}>
                    {ok && voters.map((member) => <Avatar key={member.memberId} id={member.memberId} name={member.name} size={34} font={15} />)}
                    {(!ok || voters.length === 0) && <span style={{ fontSize: 14, color: "var(--muted)" }}>{ok ? (game.hint ?? "") : "Arrive bientôt"}</span>}
                    {ok && game.id !== "snake" && (
                      <button className="btn btn-g sm" style={{ marginLeft: "auto", height: 34, fontSize: 15, padding: "0 12px" }} disabled={launched} onClick={() => onSolo(game.id!)} aria-label={`Jouer seul à ${game.title}`}>
                        SEUL
                      </button>
                    )}
                  </div>
                  {ok ? (
                    <button className={`btn ${mine ? "voted" : "btn-y"}`} style={{ width: "100%" }} disabled={launched} onClick={() => send(mine ? { type: "unvote" } : { type: "vote", game: game.id! })}>
                      {mine ? "VOTÉ ✓" : "VOTER"}
                    </button>
                  ) : (
                    <button className="btn btn-g" style={{ width: "100%" }} disabled>Verrouillé</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 34, width: 870, display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "flex", gap: 6, flex: 1 }}>
            {Array.from({ length: Math.max(hall.members.length, 1) }, (_, index) => <div key={index} className={`seg${index < best ? " on" : ""}`} />)}
          </div>
          <div className="dsp" style={{ fontSize: 22, minWidth: 170, textAlign: "right" }}>{best} / {hall.members.length} · il en faut {hall.need}</div>
        </div>
      </div>

      {banner && (
        <div style={{ position: "absolute", inset: 0, zIndex: 40, display: "grid", placeItems: "center", background: "rgba(18,10,43,.62)" }}>
          <div className="burst" />
          <div className="panel goban" style={{ padding: "30px 44px", display: "flex", flexDirection: "column", alignItems: "center", gap: 18, background: "#2d1a6e" }}>
            <div className="dsp" style={{ fontSize: 54, lineHeight: 1, color: "var(--y)", WebkitTextStroke: "10px var(--ink)", paintOrder: "stroke fill", textShadow: "0 6px 0 var(--ink)" }}>ON Y VA !</div>
            <div style={{ fontSize: 20 }}>Majorité atteinte pour <b className="dsp">{launchedTitle}</b>. Les places sont attribuées…</div>
            <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
              <button className="btn btn-y lg" onClick={onLobby}>LANCER LE LOBBY</button>
              {hall.phase === "launching" && <button className="btn btn-g sm" onClick={() => send({ type: "unvote" })}>Changer mon vote</button>}
            </div>
          </div>
        </div>
      )}
      {hall.phase === "open" && (
        <div className="panel" style={{ position: "absolute", left: 540, top: 600, zIndex: 12, padding: "12px 20px", display: "flex", alignItems: "center", gap: 16, background: "#2d1a6e" }}>
          <div className="dsp" style={{ fontSize: 22 }}>Une partie de {launchedTitle} est en cours</div>
          <button className="btn btn-y sm" onClick={onLobby}>REJOINDRE</button>
          {hall.members.some((member) => member.playing) && <button className="btn btn-g sm" onClick={() => onWatch()}>REGARDER</button>}
        </div>
      )}
      <AutoLobby active={launching} onLobby={onLobby} />
    </>
  );
}

/** Nobody has to click: the banner stays a moment, then everyone goes to the lobby together. */
function AutoLobby({ active, onLobby }: { active: boolean; onLobby: () => void }) {
  useEffect(() => {
    if (!active) return;

    const timer = setTimeout(onLobby, 1_600);

    return () => clearTimeout(timer);
  }, [active, onLobby]);

  return null;
}

function WalletOf({ hall }: { hall: HallView }) {
  const me = hall.members.find((member) => member.memberId === hall.you);

  return (
    <div className="pill">
      <Coin />
      <span className="dsp" style={{ fontSize: 22 }}>{me?.wallet === null || me === undefined ? "—" : fmt(me.wallet)}</span>
    </div>
  );
}
