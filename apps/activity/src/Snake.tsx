import { useEffect, useRef, useState } from "react";

import type { SnakeBonus, SnakeItemKind, SnakePlayer, SnakeView } from "@sakutina/activity-protocol";
import { errors } from "./messages.ts";
import type { Connection } from "./socket.ts";
import { Avatar, Back, Coin, WalletPill, chipRing, fmt } from "./ui.tsx";

/** One colour per start slot, the same on the grid, the player cards and the results. */
const COLORS = ["#ffcf3f", "#ff7eb6", "#3fd8ff", "#b69cff", "#6fe38a", "#ff9f5a", "#ff5a5a", "#ffffff"] as const;
const CELL = 25;
const CONFETTI_COLORS = ["#ffcf3f", "#ff4f8b", "#3fd8ff", "#8b4dff", "#ffffff", "#3be07a"];
const BET_COLORS: Readonly<Record<number, string>> = { 10: "#3fd8ff", 25: "#3be07a", 50: "#8b4dff", 100: "#ff4f8b" };
const ERROR_MS = 2_600;

const colorOf = (slot: number): string => COLORS[slot % COLORS.length]!;

const ITEM_NAMES: Readonly<Record<SnakeBonus, string>> = { speed: "Vitesse", grow: "Taille +", shrink: "Taille −" };
const LEGEND: readonly Readonly<{ kind: SnakeItemKind; title: string; sub: string }>[] = [
  { kind: "speed", title: "Vitesse", sub: "bonus" },
  { kind: "grow", title: "Taille +", sub: "bonus" },
  { kind: "shrink", title: "Taille −", sub: "bonus" },
  { kind: "slow", title: "Ralenti", sub: "malus" },
  { kind: "inv", title: "Inversé", sub: "malus" },
  { kind: "food", title: "Pomme", sub: "+1 case" },
];

const isMalus = (kind: SnakeItemKind): boolean => kind === "slow" || kind === "inv";
const itemClass = (kind: SnakeItemKind): string => `sn-it sn-${kind}${kind === "food" ? "" : isMalus(kind) ? " sn-mal" : " sn-bonus"}`;

const KEYS: Readonly<Record<string, 0 | 1 | 2 | 3>> = {
  ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3,
  z: 0, Z: 0, w: 0, W: 0, d: 1, D: 1, s: 2, S: 2, q: 3, Q: 3, a: 3, A: 3,
};

const pseudo = (i: number): number => {
  const x = Math.sin(i * 91.7 + 3.3) * 10000;

  return x - Math.floor(x);
};

const CONFETTI = Array.from({ length: 40 }, (_, i) => ({
  k: `k${i % 3}`,
  left: Math.round(pseudo(i) * 100),
  delay: (pseudo(i + 40) * 0.8).toFixed(2),
  dur: (2 + pseudo(i + 80) * 1.4).toFixed(2),
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
  w: 8 + Math.round(pseudo(i + 5) * 8),
  h: 12 + Math.round(pseudo(i + 9) * 10),
}));

const clock = (ms: number): string => {
  const seconds = Math.ceil(ms / 1000);

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

function Icon({ kind }: { kind: SnakeItemKind }) {
  return (
    <svg className="sn-ico" viewBox="0 0 24 24" aria-hidden="true">
      <use href={`#ic-${kind}`} />
    </svg>
  );
}

function Symbols() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <symbol id="ic-speed" viewBox="0 0 24 24"><polygon points="13,2 5,13 11,13 9,22 19,10 13,10" fill="#fff" stroke="#170b38" strokeWidth="2.2" strokeLinejoin="round" /></symbol>
        <symbol id="ic-grow" viewBox="0 0 24 24"><path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill="#fff" stroke="#170b38" strokeWidth="2.2" strokeLinejoin="round" /></symbol>
        <symbol id="ic-shrink" viewBox="0 0 24 24"><path d="M4 9.5h16v5H4z" fill="#fff" stroke="#170b38" strokeWidth="2.2" strokeLinejoin="round" /></symbol>
        <symbol id="ic-slow" viewBox="0 0 24 24"><polygon points="6,3 18,3 13,12 18,21 6,21 11,12" fill="#fff" stroke="#170b38" strokeWidth="2.2" strokeLinejoin="round" /></symbol>
        <symbol id="ic-inv" viewBox="0 0 24 24">
          <path d="M3 8h14M13 4l4 4-4 4M21 16H7M11 12l-4 4 4 4" fill="none" stroke="#170b38" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M3 8h14M13 4l4 4-4 4M21 16H7M11 12l-4 4 4 4" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </symbol>
        <symbol id="ic-food" viewBox="0 0 24 24">
          <circle cx="12" cy="14" r="8" fill="#ff3b5c" stroke="#170b38" strokeWidth="2.5" />
          <path d="M12 6C12 3 14 2 16 2 16 5 14 6 12 6Z" fill="#3be07a" stroke="#170b38" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="9" cy="11.5" r="1.8" fill="#fff" opacity=".85" />
        </symbol>
      </defs>
    </svg>
  );
}

export function SnakeScreen({ connection, onBack, spectator = false }: { connection: Connection; onBack: () => void; spectator?: boolean }) {
  const { snake, send, error, errorAt, online } = connection;

  useEffect(() => {
    if (!spectator) send({ type: "enter" });
  }, [send, spectator]);

  if (!snake) return null;

  return <SnakeBody view={snake} send={send} error={error} errorAt={errorAt} online={online} onBack={onBack} spectator={spectator} />;
}

type BodyProps = Pick<Connection, "send" | "error" | "errorAt" | "online"> & { view: SnakeView; onBack: () => void; spectator: boolean };

function SnakeBody({ view, send, error, errorAt, online, onBack, spectator }: BodyProps) {
  const me = view.players.find((player) => player.memberId === view.you) ?? null;
  const byId = new Map(view.players.map((player) => [player.memberId, player]));
  const playing = view.phase === "play" || view.phase === "roundend" || view.phase === "count";
  const [toast, setToast] = useState<string | null>(null);
  const seenError = useRef(errorAt);

  useEffect(() => {
    if (error && errorAt !== seenError.current) {
      seenError.current = errorAt;
      setToast(errors[error]);

      const timer = setTimeout(() => setToast(null), ERROR_MS);

      return () => clearTimeout(timer);
    }
  }, [error, errorAt]);

  // Keys go straight to the server, which is the only judge of a turn (and applies the inverted controls).
  const live = !spectator && me !== null && me.alive && view.phase === "play";

  useEffect(() => {
    if (!live) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === " " || event.key === "Spacebar" || event.key === "Enter") {
        event.preventDefault();

        if (!event.repeat) send({ type: "snake_use" });

        return;
      }

      const dir = KEYS[event.key];

      if (dir === undefined) return;

      event.preventDefault();

      if (!event.repeat) send({ type: "snake_dir", dir });
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [live, send]);

  const nameOf = (id: string | null): string => (id ? (byId.get(id)?.name ?? "Joueur") : "");
  const cardWidth = view.players.length > 4 ? 34 : 44;

  return (
    <div className="sn-root" style={{ position: "absolute", inset: 0 }}>
      <Symbols />

      <div style={{ position: "absolute", left: 14, top: 8, right: 14, height: 80, display: "flex", gap: 8, zIndex: 10 }}>
        <div className="sn-rblock">
          <div className="dsp" style={{ fontSize: 18, letterSpacing: ".06em", WebkitTextStroke: "5px var(--ink)", paintOrder: "stroke fill" }}>MANCHE {Math.min(view.round, view.rounds)}/{view.rounds}</div>
          <div className="dsp" style={{ fontSize: 30, color: "var(--y)", WebkitTextStroke: "7px var(--ink)", paintOrder: "stroke fill" }}>{clock(view.timeLeftMs)}</div>
        </div>
        {view.players.map((player) => {
          const dead = playing && (!player.alive || player.left) && view.phase !== "count";

          return (
            <div key={player.memberId} className={`sn-hcard${player.memberId === view.you ? " sn-me" : ""}${dead ? " sn-dead" : ""}`} style={{ borderColor: colorOf(player.slot) }}>
              <Avatar id={player.memberId} name={player.name} size={cardWidth} font={18} style={{ background: colorOf(player.slot) }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, flex: 1 }}>
                <div className="sn-nm">{player.name}{player.memberId === view.you ? " (toi)" : ""}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div className="sn-pips">{[0, 1, 2].map((k) => <i key={k} className={`sn-pip${k < player.wins ? " sn-on" : ""}`} />)}</div>
                  <span className="dsp" style={{ fontSize: 15, color: "var(--muted)" }}>✕ {player.kills}</span>
                </div>
                <div style={{ display: "flex", gap: 4, height: 11 }}>
                  {player.fx.speed > 0 && <i className="sn-fxd" style={{ background: "#ffcf3f" }} />}
                  {player.fx.slow > 0 && <i className="sn-fxd" style={{ background: "#8b4dff" }} />}
                  {player.fx.inv > 0 && <i className="sn-fxd" style={{ background: "#ff4f8b" }} />}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="panel" style={{ position: "absolute", left: 10, top: 98, width: 118, height: 550, padding: "12px 10px", display: "flex", flexDirection: "column", gap: 8, overflow: "hidden" }}>
        <div className="dsp" style={{ fontSize: 18 }}>Fil du jeu</div>
        {view.feed.map((entry) => {
          const victim = byId.get(entry.victim);
          const killer = entry.killer ? byId.get(entry.killer) : undefined;

          return (
            <div key={entry.id} className="sn-fr">
              {entry.how === "hit" && killer ? (
                <>
                  <b style={{ color: colorOf(killer.slot) }}>{killer.name}</b> a éliminé <b style={{ color: victim ? colorOf(victim.slot) : "#fff" }}>{victim?.name}</b>
                </>
              ) : (
                <>
                  <b style={{ color: victim ? colorOf(victim.slot) : "#fff" }}>{victim?.name}</b> {entry.how === "head" ? "tête contre tête" : "se mord la queue"}
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="sn-mapf">
        <div className="sn-map">
          <svg className="sn-edge" style={{ left: 482, top: 2 }} width="36" height="16" viewBox="0 0 36 16"><path d="M4 12 18 4 32 12" fill="none" stroke="#3fd8ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <svg className="sn-edge" style={{ left: 482, top: 532 }} width="36" height="16" viewBox="0 0 36 16"><path d="M4 4 18 12 32 4" fill="none" stroke="#3fd8ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <svg className="sn-edge" style={{ left: 2, top: 267 }} width="16" height="36" viewBox="0 0 16 36"><path d="M12 4 4 18 12 32" fill="none" stroke="#3fd8ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <svg className="sn-edge" style={{ left: 982, top: 267 }} width="16" height="36" viewBox="0 0 16 36"><path d="M4 4 12 18 4 32" fill="none" stroke="#3fd8ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {view.items.map((item) => (
            <div key={item.id} className={itemClass(item.kind)} style={{ left: item.x * CELL, top: item.y * CELL }}>
              <Icon kind={item.kind} />
            </div>
          ))}
          {view.snakes.map((body) => {
            const player = byId.get(body.memberId);
            const fx = player ? `${player.fx.speed > 0 ? " sn-fxs" : ""}${player.fx.slow > 0 ? " sn-fxl" : ""}${player.fx.inv > 0 ? " sn-fxi" : ""}` : "";
            const color = colorOf(player?.slot ?? 0);

            return body.cells.map(([x, y], index) => (
              <div key={`${body.memberId}-${index}`} className={`sn-sg${index === 0 ? ` sn-hd sn-d${body.dir}` : ""}${index % 2 ? " sn-alt" : ""}${fx}`} style={{ left: x * CELL, top: y * CELL, background: color }} />
            ));
          })}
          {view.pops.map((pop) => <div key={pop.id} className={`sn-pk sn-${pop.kind} sn-p${["a", "b", "c2", "d"][pop.id % 4]}`} style={{ left: pop.x * CELL, top: pop.y * CELL }} />)}
        </div>
      </div>

      {me && !me.alive && view.phase === "play" && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 104, textAlign: "center", zIndex: 25 }}>
          <span className="dsp" style={{ fontSize: 26, WebkitTextStroke: "7px var(--ink)", paintOrder: "stroke fill" }}>Tu es éliminé : tu regardes la fin de la manche</span>
        </div>
      )}
      {!spectator && !me && view.phase !== "bet" && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 104, textAlign: "center", zIndex: 25 }}>
          <span className="dsp" style={{ fontSize: 26, WebkitTextStroke: "7px var(--ink)", paintOrder: "stroke fill" }}>Une partie est en cours : tu joues la prochaine</span>
        </div>
      )}

      <div className="panel" style={{ position: "absolute", left: 1152, top: 98, width: 120, height: 550, padding: "12px 10px", display: "flex", flexDirection: "column", gap: 9 }}>
        <div className="dsp" style={{ fontSize: 18 }}>Objets</div>
        {LEGEND.map((entry) => (
          <div key={entry.kind} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ position: "relative", width: 28, height: 28, flex: "none" }}>
              <div className={itemClass(entry.kind)} style={{ left: 1, top: 1, animation: "none" }}><Icon kind={entry.kind} /></div>
            </div>
            <div className="sn-fr" style={{ lineHeight: 1.15, color: "#fff" }}>{entry.title}<br /><span style={{ color: "var(--muted)" }}>{entry.sub}</span></div>
          </div>
        ))}
      </div>

      <div style={{ position: "absolute", left: 14, right: 14, top: 662, height: 52, display: "flex", alignItems: "center", gap: 18, zIndex: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div className="sn-slot">{me?.held && <div className={itemClass(me.held)}><Icon kind={me.held} /></div>}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div className="dsp" style={{ fontSize: 18 }}>{me?.held ? ITEM_NAMES[me.held] : "Inventaire vide"}</div>
            <div className="sn-fr"><span className="sn-key">ESPACE</span> pour l'utiliser</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flex: 1, minWidth: 0 }}>
          {me && (["speed", "slow", "inv"] as const).filter((kind) => me.fx[kind] > 0).map((kind) => (
            <div key={kind} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div className={`${itemClass(kind)}`} style={{ position: "static", animation: "none", width: 26, height: 26 }}><Icon kind={kind} /></div>
              <b className="dsp" style={{ fontSize: 18 }}>{Math.ceil(me.fx[kind] / 1000)}s</b>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="dsp" style={{ fontSize: 18, color: "var(--muted)" }}>Cagnotte</span>
          <Coin />
          <b className="dsp" style={{ fontSize: 26, color: "var(--y)" }}>{fmt(view.pot)}</b>
        </div>
        <WalletPill value={view.balance ?? 0} />
        <button className="btn btn-g sm keep" onClick={onBack}>
          <Back />
          Salon
        </button>
      </div>

      {!online && <div className="toast" style={{ background: "var(--p)", fontSize: 24 }} role="status">Connexion perdue, reconnexion…</div>}
      {toast && <div className="toast" role="alert">{toast}</div>}

      {view.phase === "bet" && <BetPanel view={view} send={send} spectator={spectator} onBack={onBack} />}
      {view.phase === "count" && view.count !== null && (
        <div className="sn-ov" style={{ pointerEvents: "none" }}>
          <div key={view.count} className={`sn-cdn sn-cd${view.count % 2}`}>{view.count > 0 ? view.count : "GO !"}</div>
        </div>
      )}
      {view.phase === "roundend" && view.roundResult && (
        <div className="sn-ov" style={{ pointerEvents: "none", background: "rgba(14,7,38,.45)", borderRadius: 24 }}>
          <div>
            <div className="sn-banner">{view.roundResult.winner ? `${nameOf(view.roundResult.winner)} remporte la manche` : "Égalité"}</div>
            <div className="sn-sub2">{view.roundResult.winner ? (view.roundResult.reason === "last" ? "Dernier en vie" : "Le plus long à la fin du temps") : "Personne ne marque"}</div>
          </div>
        </div>
      )}
      {view.phase === "final" && view.final && <FinalPanel view={view} send={send} spectator={spectator} onBack={onBack} />}
    </div>
  );
}

function BetPanel({ view, send, spectator, onBack }: { view: SnakeView; send: Connection["send"]; spectator: boolean; onBack: () => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const received = useRef(Date.now());
  const me = view.players.find((player) => player.memberId === view.you);
  const ready = me?.ready ?? false;
  const chosen = view.bet ?? pick ?? view.bets[1] ?? view.bets[0] ?? 0;
  const poor = (view.balance ?? 0) < chosen;
  const waiting = view.present < 2;
  const lockedOut = (value: number) => ready || (view.bet !== null && view.bet !== value);

  useEffect(() => {
    received.current = Date.now();
  }, [view.deadline]);

  useEffect(() => {
    if (!view.deadline) return;

    const timer = setInterval(() => setNow(Date.now()), 250);

    return () => clearInterval(timer);
  }, [view.deadline]);

  const left = view.deadline ? Math.max(0, Math.ceil((view.deadline.remainingMs - (now - received.current)) / 1000)) : null;
  const readyCount = view.players.filter((player) => player.ready).length;

  return (
    <div className="sn-ov" style={{ background: "rgba(14,7,38,.78)", borderRadius: 24 }}>
      <div className="panel sn-betp">
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="dsp" style={{ fontSize: 38, WebkitTextStroke: "8px var(--ink)", paintOrder: "stroke fill", textShadow: "0 5px 0 var(--ink)" }}>Mise de départ</div>
          <div className="sn-fr" style={{ fontSize: 15 }}>Tout le monde mise la même somme. Le meilleur des 3 manches remporte la cagnotte.</div>
          <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 4 }}>
            {view.bets.map((value) => (
              <button key={value} className={`sn-cbtn${chosen === value ? " sn-sel" : ""}`} onClick={() => setPick(value)} disabled={spectator || lockedOut(value)} aria-label={`Mise ${value}`} style={{ opacity: lockedOut(value) && chosen !== value ? 0.45 : 1 }}>
                <div className="chipd" style={{ width: 76, height: 76, background: chipRing(BET_COLORS[value] ?? "#8b4dff") }}>
                  <i />
                  <b style={{ fontSize: 22 }}>{value}</b>
                </div>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 2 }}>
            <span className="dsp" style={{ fontSize: 22 }}>Cagnotte</span>
            <Coin />
            <b className="dsp" style={{ fontSize: 36, color: "var(--y)", WebkitTextStroke: "7px var(--ink)", paintOrder: "stroke fill" }}>{fmt(chosen * Math.max(view.present, readyCount))}</b>
          </div>
          <div className="sn-fr" style={{ lineHeight: 1.5, marginTop: 4 }}>
            · Bords = téléportation de l'autre côté<br />
            · Bonus : à garder (Espace) · Malus : consommés tout de suite<br />
            · Dernier en vie = manche gagnée
          </div>
          <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
            <button
              className="btn btn-y lg keep"
              style={{ width: "100%" }}
              disabled={spectator || (!ready && (waiting || poor))}
              onClick={() => send(ready ? { type: "snake_unready" } : { type: "snake_ready", bet: chosen })}
            >
              {spectator ? "Tu regardes la partie" : ready ? (waiting ? "En attente d'un autre joueur" : `En attente des autres…${left !== null ? ` ${left}s` : ""}`) : waiting ? "En attente d'un autre joueur" : poor ? "Pas assez de jetons" : "JE SUIS PRÊT"}
            </button>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 36 }}>
              <button className="btn btn-g sm keep" onClick={onBack}><Back />Salon</button>
              {ready && <span className="sn-fr">Clique à nouveau pour annuler et récupérer ta mise.</span>}
            </div>
          </div>
        </div>
        <div style={{ width: 300, display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="dsp" style={{ fontSize: 24, marginBottom: 6 }}>Dans la partie · {readyCount}</div>
          {view.players.map((player) => (
            <div key={player.memberId} className="sn-rdy">
              <Avatar id={player.memberId} name={player.name} size={38} font={17} style={{ background: colorOf(player.slot) }} />
              <b className="dsp" style={{ fontSize: 19, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{player.name}</b>
              <span className="dsp" style={{ fontSize: 16, color: player.ready ? "#3be07a" : "#9b8bd6" }}>{player.ready ? "Prêt" : "Hésite…"}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function FinalPanel({ view, send, spectator, onBack }: { view: SnakeView; send: Connection["send"]; spectator: boolean; onBack: () => void }) {
  const rows = view.final ?? [];
  const byId = new Map<string, SnakePlayer>(view.players.map((player) => [player.memberId, player]));
  const winners = rows.filter((row) => row.pay > 0);
  const iWon = winners.some((row) => row.memberId === view.you);
  const title = winners.length > 1 ? (iWon ? "Égalité, cagnotte partagée" : "Égalité en tête") : iWon ? "Tu remportes la cagnotte !" : `${byId.get(winners[0]?.memberId ?? "")?.name ?? "Personne"} remporte la cagnotte`;
  const [confetti, setConfetti] = useState(iWon);

  useEffect(() => {
    if (!iWon) return;

    const timer = setTimeout(() => setConfetti(false), 4_000);

    return () => clearTimeout(timer);
  }, [iWon]);

  return (
    <>
      <div className="sn-ov" style={{ background: "rgba(14,7,38,.82)", borderRadius: 24 }}>
        <div className="panel" style={{ width: 700, padding: "26px 30px", display: "flex", flexDirection: "column", gap: 12, animation: "slam .5s cubic-bezier(.3,1.5,.5,1) both", background: "rgba(28,14,77,.97)" }}>
          <div className="sn-banner" style={{ fontSize: 46, textAlign: "left" }}>{title}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
            {rows.map((row) => {
              const player = byId.get(row.memberId);

              return (
                <div key={row.memberId} className={`sn-rowf${row.pay > 0 ? " sn-w" : ""}`}>
                  <b className="dsp" style={{ fontSize: 26, width: 30, color: "var(--y)" }}>{row.rank}</b>
                  <Avatar id={row.memberId} name={player?.name ?? "?"} size={34} font={16} style={{ background: colorOf(player?.slot ?? 0) }} />
                  <b className="dsp" style={{ fontSize: 20, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{player?.name ?? "Joueur"}{row.memberId === view.you ? " (toi)" : ""}</b>
                  <div className="sn-pips">{[0, 1, 2].map((k) => <i key={k} className={`sn-pip${k < row.wins ? " sn-on" : ""}`} />)}</div>
                  <span className="dsp" style={{ fontSize: 16, color: "var(--muted)", width: 46, textAlign: "right" }}>✕ {row.kills}</span>
                  <b className="dsp" style={{ fontSize: 22, width: 96, textAlign: "right", color: row.pay > 0 ? "#3be07a" : "#9b8bd6" }}>{row.pay > 0 ? `+${fmt(row.pay)}` : "0"}</b>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 14, justifyContent: "flex-end", marginTop: 8 }}>
            <button className="btn btn-g keep" onClick={onBack}>Retour au salon</button>
            {!spectator && <button className="btn btn-y" onClick={() => send({ type: "snake_again" })}>Rejouer</button>}
          </div>
        </div>
      </div>
      {confetti && (
        <div style={{ position: "absolute", inset: 0, zIndex: 60, pointerEvents: "none" }}>
          {CONFETTI.map((piece, index) => (
            <i key={index} className={`sn-cf sn-${piece.k}`} style={{ left: `${piece.left}%`, animationDelay: `${piece.delay}s`, animationDuration: `${piece.dur}s`, background: piece.color, width: piece.w, height: piece.h }} />
          ))}
        </div>
      )}
    </>
  );
}
