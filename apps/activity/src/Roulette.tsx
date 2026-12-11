import { useEffect, useMemo, useRef, useState } from "react";

import type { RouletteView } from "@sakutina/activity-protocol";
import type { Connection } from "./socket.ts";
import { Avatar, Back, LevelBadge, Tag, WalletPill, chipRing, colorOf, fmt, percentOf } from "./ui.tsx";

const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const DEG = 360 / 37;
const SPIN_SECONDS = 6.2;
const COLOR_NAMES = { g: "VERT", r: "ROUGE", b: "NOIR" } as const;

type Tone = "g" | "r" | "b";

const toneOf = (n: number): Tone => (n === 0 ? "g" : RED.has(n) ? "r" : "b");

const WHEEL_BG = `conic-gradient(${ORDER.map((n, i) => `${{ g: "#2fd27a", r: "#ff4f8b", b: "#2a1f4d" }[toneOf(n)]} ${(i * DEG).toFixed(3)}deg ${((i + 1) * DEG).toFixed(3)}deg`).join(",")})`;

type Cell = Readonly<{ key: string; label: string; kind: string; col: string; row: string; name: string }>;

/** The layout of the design: zero, 36 numbers in three rows, the 2:1 columns, dozens and the six even-money cells. */
const CELLS: readonly Cell[] = [
  { key: "n0", label: "0", kind: "z", col: "1", row: "1 / span 3", name: "le zéro" },
  ...Array.from({ length: 36 }, (_, i): Cell => {
    const n = i + 1;

    return { key: `n${n}`, label: `${n}`, kind: toneOf(n), col: `${2 + Math.floor((n - 1) / 3)}`, row: `${3 - ((n - 1) % 3)}`, name: `le ${n}` };
  }),
  { key: "c3", label: "2:1", kind: "o", col: "14", row: "1", name: "la colonne du haut" },
  { key: "c2", label: "2:1", kind: "o", col: "14", row: "2", name: "la colonne du milieu" },
  { key: "c1", label: "2:1", kind: "o", col: "14", row: "3", name: "la colonne du bas" },
  { key: "d1", label: "1re douzaine", kind: "o", col: "2 / span 4", row: "4", name: "la première douzaine" },
  { key: "d2", label: "2e douzaine", kind: "o", col: "6 / span 4", row: "4", name: "la deuxième douzaine" },
  { key: "d3", label: "3e douzaine", kind: "o", col: "10 / span 4", row: "4", name: "la troisième douzaine" },
  { key: "low", label: "1 à 18", kind: "o", col: "2 / span 2", row: "5", name: "manque, 1 à 18" },
  { key: "even", label: "Pair", kind: "o", col: "4 / span 2", row: "5", name: "pair" },
  { key: "red", label: "Rouge", kind: "or", col: "6 / span 2", row: "5", name: "rouge" },
  { key: "black", label: "Noir", kind: "ob", col: "8 / span 2", row: "5", name: "noir" },
  { key: "odd", label: "Impair", kind: "o", col: "10 / span 2", row: "5", name: "impair" },
  { key: "high", label: "19 à 36", kind: "o", col: "12 / span 2", row: "5", name: "passe, 19 à 36" },
];

const KEY_NAMES: Readonly<Record<string, string>> = { red: "Rouge", black: "Noir", odd: "Impair", even: "Pair", low: "1-18", high: "19-36", d1: "1re 12", d2: "2e 12", d3: "3e 12", c1: "Col. bas", c2: "Col. milieu", c3: "Col. haut" };
const keyName = (key: string): string => (key.startsWith("n") ? `N°${key.slice(1)}` : (KEY_NAMES[key] ?? key));

/** Same tests as the server's (`domain/casino/roulette-table.ts`), only to light up the winning cells. */
function wins(key: string, n: number): boolean {
  if (key.startsWith("n")) return Number(key.slice(1)) === n;

  if (n === 0) return false;

  switch (key) {
    case "red": return toneOf(n) === "r";
    case "black": return toneOf(n) === "b";
    case "odd": return n % 2 === 1;
    case "even": return n % 2 === 0;
    case "low": return n <= 18;
    case "high": return n >= 19;
    case "d1": return n <= 12;
    case "d2": return n >= 13 && n <= 24;
    case "d3": return n >= 25;
    case "c1": return n % 3 === 1;
    case "c2": return n % 3 === 2;
    case "c3": return n % 3 === 0;
    default: return false;
  }
}

const tier = (amount: number): string => (amount >= 100 ? "#ffcf3f" : amount >= 25 ? "#8b4dff" : amount >= 10 ? "#3fd8ff" : "#ff4f8b");
const CHIPS = [5, 10, 25, 100] as const;
const CONFETTI_COLORS = ["#ffcf3f", "#ff4f8b", "#3fd8ff", "#8b4dff", "#ffffff", "#3be07a"];
const pseudo = (i: number) => {
  const x = Math.sin(i * 91.7 + 3.3) * 10_000;

  return x - Math.floor(x);
};
const CONFETTI = Array.from({ length: 44 }, (_, i) => ({
  k: `k${i % 3}`,
  left: Math.round(pseudo(i) * 100),
  delay: (pseudo(i + 50) * 1.2).toFixed(2),
  dur: (2.2 + pseudo(i + 99) * 1.6).toFixed(2),
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
  w: 8 + Math.round(pseudo(i + 7) * 8),
  h: 12 + Math.round(pseudo(i + 17) * 10),
}));

const sum = (slip: Readonly<Record<string, number>>): number => Object.values(slip).reduce((total, amount) => total + amount, 0);

export function RouletteScreen({ connection, onBack, spectator = false }: { connection: Connection; onBack: () => void; spectator?: boolean }) {
  const { roulette, rouletteAt, send, error, online } = connection;

  // A spectator never takes a place at the wheel; `enter` is what turns them into a player.
  useEffect(() => {
    if (!spectator) send({ type: "enter" });
  }, [send, spectator]);

  if (!roulette) return null;

  return <RouletteBody view={roulette} viewAt={rouletteAt} send={send} error={error} online={online} onBack={onBack} spectator={spectator} />;
}

function RouletteBody({ view, viewAt, send, error, online, onBack, spectator }: Pick<Connection, "send" | "error" | "online"> & { view: RouletteView; viewAt: number; onBack: () => void; spectator: boolean }) {
  const [chip, setChip] = useState<number>(10);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [order, setOrder] = useState<readonly Readonly<{ key: string; amount: number }>[]>([]);
  const [last, setLast] = useState<Readonly<Record<string, number>>>({});
  const [angles, setAngles] = useState({ wheel: 0, ball: 0, seconds: 0 });
  const wheel = useRef(0);
  const ball = useRef(0);
  const [, setTick] = useState(0);
  const [shownError, setShownError] = useState<string | null>(null);
  const committed = view.mine !== null;
  const slip = view.mine ?? draft;
  const slipTotal = sum(slip);
  const wallet = (view.balance ?? 0) - (committed ? 0 : slipTotal);
  const landed = view.phase === "result";
  const result = landed ? view.result : null;
  const mineNet = view.players.find((player) => player.memberId === view.you)?.net ?? null;

  // A smooth countdown bar needs more than the one message the server sends per phase.
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 250);

    return () => clearInterval(timer);
  }, []);

  // New betting window: an empty layout, and last round's slip kept for « Mêmes mises ».
  useEffect(() => {
    if (view.phase === "bet" && !view.mine) {
      setDraft({});
      setOrder([]);
    }
  }, [view.round, view.phase, view.mine]);

  useEffect(() => {
    if (view.mine) setLast(view.mine);
  }, [view.mine]);

  // The wheel turns the way the design does: five turns plus a random part, the ball the other way, then it drops.
  // Once per round: later messages of the same spin (wallets refreshing) must not make it turn again.
  const spun = useRef(0);

  useEffect(() => {
    if (view.phase !== "spin" || view.result === null || spun.current === view.round) return;

    spun.current = view.round;

    const index = ORDER.indexOf(view.result);
    const left = view.deadline ? Math.max(0, view.deadline.remainingMs - (Date.now() - viewAt)) / 1_000 : SPIN_SECONDS;

    wheel.current += 360 * 5 + Math.random() * 360;
    const fin = (((index + 0.5) * DEG + wheel.current) % 360 + 360) % 360;

    ball.current = fin + 360 * Math.floor((ball.current - 360 * 4 - fin) / 360);
    setAngles({ wheel: wheel.current, ball: ball.current, seconds: Math.min(SPIN_SECONDS, left) });
  }, [view.phase, view.round, view.result, view.deadline, viewAt]);

  useEffect(() => {
    if (!error) return;

    setShownError(error);

    const timer = setTimeout(() => setShownError(null), 2_800);

    return () => clearTimeout(timer);
  }, [error, viewAt]);

  const place = (key: string) => {
    if (view.phase !== "bet" || committed) return;
    if (slipTotal + chip > (view.balance ?? 0) || slipTotal + chip > view.limits.max) return;

    setDraft((current) => ({ ...current, [key]: (current[key] ?? 0) + chip }));
    setOrder((current) => [...current, { key, amount: chip }]);
  };

  const undo = () => {
    const entry = order.at(-1);

    if (!entry || committed) return;

    setOrder(order.slice(0, -1));
    setDraft((current) => {
      const next = { ...current, [entry.key]: (current[entry.key] ?? 0) - entry.amount };

      if ((next[entry.key] ?? 0) <= 0) delete next[entry.key];

      return next;
    });
  };

  const rebet = () => {
    const next = { ...draft };
    const added: { key: string; amount: number }[] = [];
    let running = slipTotal;

    for (const [key, amount] of Object.entries(last)) {
      if (running + amount > (view.balance ?? 0) || running + amount > view.limits.max) continue;

      next[key] = (next[key] ?? 0) + amount;
      added.push({ key, amount });
      running += amount;
    }

    setDraft(next);
    setOrder((current) => [...current, ...added]);
  };

  const dots = useMemo(() => {
    const byCell: Record<string, string[]> = {};

    for (const entry of view.slips) {
      if (entry.memberId !== view.you) (byCell[entry.key] ??= []).push(colorOf(entry.memberId));
    }

    return byCell;
  }, [view.slips, view.you]);

  const remaining = view.deadline ? Math.max(0, view.deadline.remainingMs - (Date.now() - viewAt)) : 0;
  const secs = Math.ceil(remaining / 1_000);
  const everyoneElse = view.players.filter((player) => player.memberId !== view.you);
  const waiting = view.phase === "bet" && committed;
  let status = `Faites vos jeux · ${secs} s`;

  if (waiting) status = "En attente des autres…";
  if (view.phase === "spin") status = "Rien ne va plus…";
  if (result !== null) status = `Le ${result}, ${COLOR_NAMES[toneOf(result)].toLowerCase()}`;

  const poor = view.balance !== null && view.balance < view.limits.min && !committed && slipTotal === 0;
  const readyText = view.phase === "bet" ? (committed ? "EN ATTENTE…" : poor ? "PLUS DE JETONS" : slipTotal > 0 && slipTotal < view.limits.min ? `MISE MIN. ${view.limits.min}` : `PRÊT${slipTotal ? ` · ${fmt(slipTotal)}` : ""}`) : view.phase === "spin" ? "LA BILLE TOURNE" : "TIRAGE SUIVANT…";
  const canReady = view.phase === "bet" && (committed || slipTotal >= view.limits.min);
  const pocketWon = result !== null && Object.keys(slip).some((key) => key.startsWith("n") && wins(key, result));
  const fx = pocketWon ? "plein" : (mineNet ?? 0) > 0 ? "win" : "none";
  const tone = result === null ? "g" : toneOf(result);
  const hadBets = mineNet !== null;
  const netText = !hadBets ? "Pas de mise" : mineNet > 0 ? `+${fmt(mineNet)}` : mineNet < 0 ? `−${fmt(-mineNet)}` : "Mise rendue";

  return (
    <div className={fx === "plein" && landed ? "shk1" : ""} key={fx === "plein" && landed ? `plein-${view.round}` : "calm"} style={{ position: "absolute", inset: 0 }}>
      <div style={{ position: "absolute", left: 24, top: 16, right: 24, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 40 }}>
        <button className="btn btn-g sm keep" onClick={onBack}>
          <Back />
          Salon
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div className="logo" style={{ fontSize: 34 }}>ROULETTE</div>
          <Tag>Tirage {view.round}</Tag>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {view.level && <LevelBadge level={view.level.level} percent={percentOf(view.level)} />}
          <WalletPill value={wallet} />
        </div>
      </div>

      {!online && <div className="toast" style={{ background: "var(--p)", fontSize: 24 }} role="status">Connexion perdue, reconnexion…</div>}

      <div style={{ position: "absolute", left: 24, top: 84, width: 400, height: 400 }}>
        <div className="rail" />
        <div className="disc" style={{ background: WHEEL_BG, transform: `rotate(${angles.wheel.toFixed(2)}deg)`, transition: `transform ${angles.seconds}s cubic-bezier(.2,.6,.15,1)` }}>
          <div className="dv" />
          {ORDER.map((n, i) => (
            <span key={n} className="nl" style={{ transform: `rotate(${((i + 0.5) * DEG).toFixed(3)}deg) translateY(-138px)` }}>{n}</span>
          ))}
          <div className="rcone" />
        </div>
        <div className="ballc" style={{ transform: `rotate(${angles.ball.toFixed(2)}deg)`, transition: `transform ${angles.seconds}s cubic-bezier(.2,.6,.15,1)` }}>
          <i key={landed ? view.round : "rolling"} className={`ball${landed ? " bd0" : ""}`} />
        </div>
        <div className="hub" style={{ background: result === null ? "#170b38" : { g: "#2fd27a", r: "#ff4f8b", b: "#1b1238" }[tone] }}>
          {result !== null ? (
            <span className="hnum" key={view.round}>{result}</span>
          ) : (
            <svg width="54" height="54" viewBox="0 0 46 46" aria-hidden="true">
              <path d="M23 4l5.500 12 13 1.300-9.800 8.600 2.900 12.800L23 32l-11.600 6.700 2.900-12.800L4.500 17.300 17.500 16z" fill="#ffcf3f" stroke="#170b38" strokeWidth="3" strokeLinejoin="round" />
            </svg>
          )}
        </div>
      </div>

      <div style={{ position: "absolute", left: 24, top: 500, width: 400, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        <div className="dsp" style={{ fontSize: 26, lineHeight: 1, WebkitTextStroke: "6px var(--ink)", paintOrder: "stroke fill" }} role="status">{status}</div>
        <div className="tb2">
          <i style={{ width: `${view.phase === "bet" && view.deadline ? Math.max(0, (remaining / view.deadline.durationMs) * 100) : 0}%`, background: secs <= 5 ? "#ff4f8b" : "#ffcf3f" }} />
        </div>
      </div>

      <div style={{ position: "absolute", left: 24, top: 582, width: 400 }}>
        <div className="tag" style={{ marginBottom: 10 }}>Derniers tirages</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 50 }}>
          {view.history.map((n, index) => (
            <div key={`${view.round}-${index}`} className={`hc2 ${toneOf(n)}${index === 0 ? " n" : ""}`}>{n}</div>
          ))}
        </div>
      </div>

      <div className="felt2">
        <div className="bgrid">
          {CELLS.map((cell) => {
            const amount = slip[cell.key] ?? 0;
            const winning = result !== null && wins(cell.key, result);

            return (
              <button key={cell.key} className={`cell ${cell.kind}${winning ? " win" : ""}`} style={{ gridColumn: cell.col, gridRow: cell.row }} onClick={() => place(cell.key)} aria-label={`Miser sur ${cell.name}`}>
                <span>{cell.label}</span>
                {amount > 0 && (
                  <span className="chipd mc" style={{ background: chipRing(tier(amount)) }}>
                    <i style={{ background: tier(amount) }} />
                    <b>{amount}</b>
                  </span>
                )}
                <span className="dots">{(dots[cell.key] ?? []).map((color, index) => <i key={index} style={{ background: color }} />)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ position: "absolute", left: 479, top: 454, width: 752, height: 92, display: "flex", alignItems: "center", gap: 22 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {CHIPS.map((value) => (
            <button key={value} className={`chipbtn${chip === value ? " sel" : ""}`} onClick={() => setChip(value)} aria-label={`Jeton de ${value}`}>
              <span className="chipd" style={{ background: chipRing(tier(value)) }}>
                <i style={{ background: tier(value) }} />
                <b>{value}</b>
              </span>
            </button>
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, width: 236 }}>
          <button className="btn btn-g sm" style={{ padding: 0 }} onClick={undo} disabled={view.phase !== "bet" || committed || order.length === 0}>Annuler</button>
          <button className="btn btn-g sm" style={{ padding: 0 }} onClick={() => { setDraft({}); setOrder([]); }} disabled={view.phase !== "bet" || committed || slipTotal === 0}>Effacer</button>
          <button className="btn btn-g sm" style={{ padding: 0, gridColumn: "1 / span 2" }} onClick={rebet} disabled={view.phase !== "bet" || committed || Object.keys(last).length === 0}>Mêmes mises</button>
        </div>
        <button
          className={`btn ${committed ? "btn-c" : "btn-y"} lg`}
          style={{ flex: 1, padding: "0 12px", fontSize: 22 }}
          disabled={!canReady}
          onClick={() => send(committed ? { type: "roulette_unready" } : { type: "roulette_ready", bets: draft })}
        >
          {readyText}
        </button>
      </div>

      <div style={{ position: "absolute", left: 479, top: 558, width: 752, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 16px" }}>
        {[...view.players.filter((player) => player.memberId === view.you), ...everyoneElse].slice(0, 4).map((player) => {
          const mine = !spectator && player.memberId === view.you;
          const total = mine ? slipTotal : player.total;
          const cells = mine ? Object.keys(slip).length : player.cells;
          const first = mine ? Object.keys(slip)[0] : player.firstKey;
          const sub = mine
            ? cells ? `${fmt(total)} sur ${cells} case${cells > 1 ? "s" : ""}` : "Pas encore misé"
            : player.ready && first ? `${keyName(first)}${cells > 1 ? ` + ${cells - 1}` : ""} · ${fmt(total)}` : "Réfléchit…";

          return (
            <div key={player.memberId} className={`pc2${mine ? " me" : ""}`}>
              <Avatar id={player.memberId} name={player.name} size={46} font={22} />
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                <b className="dsp" style={{ fontSize: 20, lineHeight: 1.1 }}>{player.name}{mine ? " (toi)" : ""}</b>
                <span style={{ fontSize: 14, color: mine ? "#fff" : "#d6c8ff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</span>
              </div>
              {(mine ? committed : player.ready) && (
                <div className="okc">
                  <svg width="14" height="14" viewBox="0 0 22 22" aria-label="Prêt"><path d="M4 11.500l5 5L18 6" fill="none" stroke="#170b38" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </div>
              )}
              {landed && player.net !== null && (
                <div key={view.round} className={`dlt2 ${player.net > 0 ? "pos" : "neg"}`}>{player.net > 0 ? "+" : player.net < 0 ? "−" : ""}{fmt(Math.abs(player.net))}</div>
              )}
            </div>
          );
        })}
      </div>

      {landed && fx !== "none" && (
        <div style={{ position: "absolute", inset: 0, zIndex: 55, pointerEvents: "none" }} key={`conf-${view.round}`}>
          {(fx === "plein" ? CONFETTI : CONFETTI.slice(0, 26)).map((piece, index) => (
            <i key={index} className={`cf ${piece.k}`} style={{ left: `${piece.left}%`, animationDelay: `${piece.delay}s`, animationDuration: `${piece.dur}s`, background: piece.color, width: piece.w, height: piece.h }} />
          ))}
        </div>
      )}
      {landed && fx === "plein" && (
        <div className="resw" style={{ zIndex: 59 }} key={`plein-${view.round}`}>
          <div className="rays" />
          <div className="bjtxt dsp">PLEIN !</div>
          <div className="bjsub dsp">35 pour 1</div>
        </div>
      )}
      {landed && result !== null && (
        <div className="resw" key={`res-${view.round}`}>
          <div className="resb">
            <div className={`rnum ${tone}`}>{result}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <b className="dsp" style={{ fontSize: 34, lineHeight: 1 }}>{result} · {COLOR_NAMES[tone]}</b>
              <b className="dsp" style={{ fontSize: 44, lineHeight: 1, color: (mineNet ?? 0) > 0 ? "#ffcf3f" : (mineNet ?? 0) < 0 ? "#ff9cc0" : "#3fd8ff", WebkitTextStroke: "7px var(--ink)", paintOrder: "stroke fill" }}>{netText}</b>
            </div>
          </div>
        </div>
      )}
      {shownError && <div className="toast" style={{ background: "var(--p)", fontSize: 26 }} role="alert">{ROULETTE_ERRORS[shownError] ?? "Une erreur est survenue."}</div>}
    </div>
  );
}

const ROULETTE_ERRORS: Readonly<Record<string, string>> = {
  bad_bet: "Mise invalide.",
  no_slip: "Place au moins un jeton.",
  bet_limits: "Mise hors des limites du serveur.",
  insufficient_funds: "Tu n'as pas assez de pièces.",
  wrong_phase: "Trop tard : la bille est lancée.",
  seated: "Ta grille est déjà validée.",
  game_closed: "La roulette est fermée sur ce serveur.",
  casino_limit: "Le casino ne peut pas couvrir cette mise pour l'instant.",
  spectating: "Tu regardes la partie : rejoins-la pour jouer.",
  unauthorized: "Session expirée : relance l'Activity.",
};
