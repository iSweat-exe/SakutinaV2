import { useEffect, useMemo, useRef, useState } from "react";

import type { SlotSymbol, SlotsSpin, SlotsView } from "@sakutina/activity-protocol";
import { errors } from "./messages.ts";
import type { Connection } from "./socket.ts";
import { Avatar, Back, Coin, LevelBadge, WalletPill, fmt, percentOf } from "./ui.tsx";

const SYMBOLS: readonly SlotSymbol[] = ["cherry", "lemon", "plum", "bell", "seven"];
const NAMES: Readonly<Record<SlotSymbol, string>> = { cherry: "cerises", lemon: "citrons", plum: "prunes", bell: "cloches", seven: "sept" };
const BETS = [10, 25, 50, 100, 250, 500];
const CONFETTI_COLORS = ["#ffcf3f", "#ff4f8b", "#3fd8ff", "#8b4dff", "#ffffff", "#3be07a"];
/** Reels stop one after another; a near miss on the rare symbols makes the last one wait. */
const STOP_MS = [1_000, 1_550, 2_100] as const;
const TEASE_MS = 1_300;
const SETTLE_MS = 650;

const pseudo = (i: number): number => {
  const x = Math.sin(i * 91.7 + 3.3) * 10000;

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

const pick = (): SlotSymbol => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]!;

/**
 * Only the middle line is played, and the server draws it. The rows above and below are decoration: they are never
 * allowed to form three of a kind, so the screen cannot show a win that does not exist.
 */
function filler(): readonly [SlotSymbol, SlotSymbol, SlotSymbol] {
  for (;;) {
    const row: [SlotSymbol, SlotSymbol, SlotSymbol] = [pick(), pick(), pick()];

    if (!(row[0] === row[1] && row[1] === row[2])) return row;
  }
}

type Column = Readonly<{ cells: readonly SlotSymbol[]; fin: readonly [SlotSymbol, SlotSymbol, SlotSymbol] }>;

/** Columns for a result: the middle row is the server's, the other two are filler that never completes a row. */
function columnsFor(reels: SlotsSpin["reels"]): Column[] {
  const top = filler();
  const bottom = filler();

  return reels.map((symbol, index) => ({ cells: Array.from({ length: 15 }, pick), fin: [top[index]!, symbol, bottom[index]!] }));
}

type ReelState = "rest" | "spin" | "stop";

export function Sym({ id, size }: { id: SlotSymbol; size: number }) {
  switch (id) {
    case "cherry":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Cerises">
          <path d="M50 12 Q40 40 30 66 M50 12 Q62 38 70 64" fill="none" stroke="#2a9d3a" strokeWidth="6" strokeLinecap="round" />
          <path d="M50 12 Q68 4 82 16 Q66 26 50 12Z" fill="#3be07a" stroke="#170b38" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="30" cy="70" r="20" fill="#ff3b5c" stroke="#170b38" strokeWidth="5" />
          <circle cx="70" cy="68" r="20" fill="#ff3b5c" stroke="#170b38" strokeWidth="5" />
          <circle cx="23" cy="63" r="5" fill="#fff" opacity=".85" />
          <circle cx="63" cy="61" r="5" fill="#fff" opacity=".85" />
        </svg>
      );
    case "lemon":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Citron">
          <ellipse cx="50" cy="54" rx="38" ry="28" fill="#ffe15c" stroke="#170b38" strokeWidth="5" transform="rotate(-20 50 54)" />
          <circle cx="17" cy="68" r="7" fill="#ffe15c" stroke="#170b38" strokeWidth="4" />
          <circle cx="83" cy="40" r="7" fill="#ffe15c" stroke="#170b38" strokeWidth="4" />
          <path d="M30 44Q42 32 58 34" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".8" />
          <path d="M52 24 Q66 10 80 16 Q70 30 52 24Z" fill="#3be07a" stroke="#170b38" strokeWidth="4" strokeLinejoin="round" />
        </svg>
      );
    case "plum":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Prune">
          <path d="M50 22 Q50 10 58 6" fill="none" stroke="#170b38" strokeWidth="5" strokeLinecap="round" />
          <circle cx="50" cy="58" r="34" fill="#8b4dff" stroke="#170b38" strokeWidth="5" />
          <path d="M50 26 Q42 58 50 90" fill="none" stroke="#5a2fc4" strokeWidth="4" strokeLinecap="round" />
          <path d="M52 20 Q68 8 82 16 Q72 32 52 20Z" fill="#3be07a" stroke="#170b38" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="34" cy="46" r="6" fill="#fff" opacity=".7" />
        </svg>
      );
    case "bell":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Cloche">
          <path d="M50 14 C30 14 26 34 26 52 C26 66 18 70 14 78 L86 78 C82 70 74 66 74 52 C74 34 70 14 50 14Z" fill="#ffcf3f" stroke="#170b38" strokeWidth="5" strokeLinejoin="round" />
          <circle cx="50" cy="86" r="9" fill="#ff4f8b" stroke="#170b38" strokeWidth="4.5" />
          <circle cx="50" cy="12" r="6" fill="#ffcf3f" stroke="#170b38" strokeWidth="4" />
          <path d="M36 30 Q34 44 36 56" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".8" />
        </svg>
      );
    case "seven":
      return (
        <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Sept">
          <text x="50" y="82" textAnchor="middle" fontFamily="Lilita One,sans-serif" fontSize="96" fill="#ff3b5c" stroke="#170b38" strokeWidth="12" paintOrder="stroke">7</text>
          <path d="M26 30 H70" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".7" />
        </svg>
      );
  }
}

/** Cells of the middle line that make the spin pay, to light them up. */
function winningCells(reels: SlotsSpin["reels"]): ReadonlySet<number> {
  if (reels[0] === reels[1] && reels[1] === reels[2]) return new Set([0, 1, 2]);

  const cherries = reels.flatMap((symbol, index) => (symbol === "cherry" ? [index] : []));

  return cherries.length === 2 ? new Set(cherries) : new Set();
}

const describe = (reels: SlotsSpin["reels"], jackpot: number): string => {
  if (jackpot > 0) return "JACKPOT";
  if (reels[0] === reels[1] && reels[1] === reels[2]) return `3 ${NAMES[reels[0]]}`;

  return "2 cerises";
};

type Tier = "none" | "small" | "big" | "jp";

const tierOf = (spin: SlotsSpin): Tier => {
  if (spin.jackpot > 0) return "jp";
  if (spin.payout <= 0) return "none";

  return spin.payout / spin.bet >= 10 ? "big" : "small";
};

export function SlotsScreen({ connection, onBack, spectator = false }: { connection: Connection; onBack: () => void; spectator?: boolean }) {
  const { slots, send, error, online } = connection;

  useEffect(() => {
    if (!spectator) send({ type: "enter" });
  }, [send, spectator]);

  if (!slots) return null;

  return <SlotsBody view={slots} viewAt={connection.slotsAt} send={send} error={error} online={online} onBack={onBack} />;
}

function SlotsBody({ view, viewAt, send, error, online, onBack }: Pick<Connection, "send" | "error" | "online"> & { view: SlotsView; viewAt: number; onBack: () => void }) {
  const bets = useMemo(() => {
    const allowed = BETS.filter((value) => value >= view.limits.min && value <= view.limits.max);

    return allowed.length > 0 ? allowed : [view.limits.min];
  }, [view.limits.min, view.limits.max]);
  const [bet, setBet] = useState(() => bets.find((value) => value >= 25) ?? bets[0]!);
  const [phase, setPhase] = useState<"idle" | "spin" | "result">("idle");
  const [reels, setReels] = useState<readonly ReelState[]>(["rest", "rest", "rest"]);
  const [columns, setColumns] = useState<Column[]>(() => columnsFor(["lemon", "plum", "cherry"]));
  const [winCells, setWinCells] = useState<ReadonlySet<number>>(new Set());
  const [tease, setTease] = useState(false);
  const [fast, setFast] = useState(false);
  const [lever, setLever] = useState(0);
  const [tier, setTier] = useState<Tier>("none");
  const [won, setWon] = useState(0);
  const [wonShown, setWonShown] = useState(0);
  const [wallet, setWallet] = useState(view.balance ?? 0);
  const [pot, setPot] = useState(view.pot);
  const [shake, setShake] = useState(0);
  const [shownError, setShownError] = useState<string | null>(null);
  const [fresh, setFresh] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // A spin already on the server when the screen opens was seen before: only the ones that arrive afterwards animate.
  const seen = useRef(view.spin?.id ?? 0);
  const shownWallet = useRef(wallet);
  const feedHead = useRef(view.feed[0]?.id ?? 0);

  shownWallet.current = wallet;

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // While nothing is turning, the wallet and the pot simply follow the server (a /work done elsewhere, other players' losses).
  useEffect(() => {
    if (phase !== "idle") return;

    setWallet(view.balance ?? 0);
    setPot(view.pot);
  }, [phase, view.balance, view.pot]);

  useEffect(() => {
    const head = view.feed[0]?.id ?? 0;

    if (head !== feedHead.current) {
      feedHead.current = head;
      setFresh((n) => n + 1);
    }
  }, [view.feed]);

  useEffect(() => {
    if (!error) return;

    setShownError(errors[error]);

    const timer = setTimeout(() => setShownError(null), 2_800);

    return () => clearTimeout(timer);
  }, [error, viewAt]);

  useEffect(() => {
    const spin = view.spin;

    if (!spin || spin.id === seen.current) return;

    seen.current = spin.id;
    timers.current.forEach(clearTimeout);
    timers.current = [];

    const cols = columnsFor(spin.reels);
    const outcome = winningCells(spin.reels);
    const near = spin.reels[0] === spin.reels[1] && spin.reels[2] !== spin.reels[0] && (spin.reels[0] === "seven" || spin.reels[0] === "bell");
    const total = spin.payout + spin.jackpot;
    const level = tierOf(spin);
    const stops = [STOP_MS[0], STOP_MS[1], STOP_MS[2] + (near ? TEASE_MS : 0)] as const;

    // The server has already settled the money: the screen shows the stake leaving now and the win only when the reels stop.
    setWallet(shownWallet.current - spin.bet);
    setPhase("spin");
    setLever((n) => n + 1);
    setColumns(cols);
    setReels(["spin", "spin", "spin"]);
    setWinCells(new Set());
    setWon(0);
    setWonShown(0);
    setTier("none");
    setFast(true);
    setTease(false);

    if (near) later(() => setTease(true), 1_700);

    stops.forEach((ms, index) =>
      later(() => {
        setReels((current) => current.map((state, i) => (i === index ? "stop" : state)));

        if (index === 2) {
          setTease(false);
          setFast(false);
        }
      }, ms),
    );

    later(() => {
      setPhase("result");
      setWinCells(outcome);
      setWon(total);
      setTier(level);
      setWallet(view.balance ?? 0);
      setPot(view.pot);

      if (level === "jp") setShake((n) => (n % 2) + 1);

      if (total > 0) {
        const steps = 22;

        for (let i = 1; i <= steps; i += 1) later(() => setWonShown(Math.round(total * (i / steps))), i * 30);
      }
    }, stops[2] + SETTLE_MS);

    later(() => setPhase("idle"), stops[2] + SETTLE_MS + (level === "big" || level === "jp" ? 3_600 : 900));
  }, [view.spin, view.balance, view.pot]);

  const busy = phase !== "idle";
  const poor = (view.balance ?? 0) < bet;
  const step = (direction: number) => {
    if (busy) return;

    setBet(bets[Math.max(0, Math.min(bets.length - 1, bets.indexOf(bet) + direction))]!);
  };
  const max = () => {
    if (busy) return;

    setBet(bets.filter((value) => value <= (view.balance ?? 0)).at(-1) ?? bets[0]!);
  };
  const spin = () => {
    if (busy || poor) return;

    send({ type: "slots_spin", bet });
  };

  const order: SlotSymbol[] = ["seven", "bell", "plum", "lemon", "cherry"];
  const pays = [...order.map((symbol) => ({ symbol, rule: "3 alignés", mult: `×${view.pays.triple[symbol]}` })), { symbol: "cherry" as const, rule: "2 cerises", mult: `×${view.pays.twoCherries.toLocaleString("fr-FR")}` }];

  return (
    <div className={shake ? `shk${shake}` : ""} style={{ position: "absolute", inset: 0 }}>
      <div style={{ position: "absolute", left: 24, top: 16, right: 24, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 40 }}>
        <button className="btn btn-g sm keep" onClick={onBack}>
          <Back />
          Salon
        </button>
        <div className="logo" style={{ fontSize: 34 }}>MACHINE À SOUS</div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {view.level && <LevelBadge level={view.level.level} percent={percentOf(view.level)} />}
          <WalletPill value={wallet} />
        </div>
      </div>

      {!online && <div className="toast" style={{ background: "var(--p)", fontSize: 24 }} role="status">Connexion perdue, reconnexion…</div>}
      {shownError && <div className="toast" role="alert">{shownError}</div>}

      <div className="panel" style={{ position: "absolute", left: 24, top: 84, width: 290, height: 516, padding: "18px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="dsp" style={{ fontSize: 24, padding: "0 6px" }}>Gains du salon</div>
        {view.feed.length === 0 && <div style={{ fontSize: 14, color: "var(--muted)", padding: "0 6px" }}>Les gains de la table apparaissent ici.</div>}
        {view.feed.map((entry, index) => (
          <div key={entry.id} className={`sl-feed${index === 0 ? ` sl-fr${fresh % 2}` : ""}`}>
            <Avatar id={entry.memberId} name={entry.name} size={40} font={18} />
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
              <b className="dsp" style={{ fontSize: 18, lineHeight: 1.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.name}</b>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>{describe(entry.reels, entry.jackpot)}</span>
            </div>
            <b className="dsp" style={{ fontSize: 22, color: "var(--y)" }}>+{fmt(entry.payout + entry.jackpot)}</b>
          </div>
        ))}
      </div>

      <div className={`sl-cab${tease ? " tease" : ""}${fast ? " fast" : ""}`}>
        <div className="sl-bulbs">{Array.from({ length: 17 }, (_, i) => <i key={i} className={`sl-bulb ${i % 2 ? "a" : "b"}`} />)}</div>
        <div className="sl-jp">
          <span className="dsp" style={{ fontSize: 20, color: "#d6c8ff", letterSpacing: ".08em" }}>CAGNOTTE</span>
          <b className="dsp" style={{ fontSize: 34, color: "#ffcf3f", textShadow: "0 0 12px rgba(255,207,63,.7)" }}>{fmt(pot)}</b>
          <Coin />
        </div>
        <div className="sl-reelwin">
          {columns.map((column, ri) => {
            const state = reels[ri]!;
            const cells = column.cells.slice();

            if (state !== "spin") {
              cells[3] = column.fin[0];
              cells[4] = column.fin[1];
              cells[5] = column.fin[2];
            }

            return (
              <div key={ri} className="sl-reel">
                <div className={`sl-strip ${state}`}>
                  {cells.map((symbol, ci) => (
                    <div key={ci} className={`sl-ch${state !== "spin" && ci === 4 && winCells.has(ri) ? " win" : ""}`}>
                      <Sym id={symbol} size={84} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="sl-sh" />
          <div style={{ position: "absolute", left: 0, right: 0, top: 108, height: 108, border: "4px solid rgba(255,207,63,.55)", borderLeft: 0, borderRight: 0, pointerEvents: "none" }} aria-hidden="true" />
        </div>
        <div style={{ position: "absolute", left: 36, right: 36, top: 452, display: "flex", gap: 24 }}>
          <div className="sl-led"><small>MISE</small><b>{fmt(bet)}</b></div>
          <div className="sl-led"><small>GAIN</small><b>{fmt(wonShown)}</b></div>
        </div>
        {phase === "result" && tier === "small" && <div className="sl-small" style={{ left: 300 }}>+{fmt(won)}</div>}
      </div>

      <button className={`sl-lever sl-lp${lever === 0 ? "x" : lever % 2}`} onClick={spin} disabled={busy || poor} aria-label="Tirer le levier">
        <div className="sl-lvslot" />
        <div className="sl-lvstick" />
        <div className="sl-lvball" />
      </button>

      <div className="panel" style={{ position: "absolute", left: 1008, top: 84, width: 248, height: 516, padding: "18px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="dsp" style={{ fontSize: 24, padding: "0 6px" }}>Tableau des gains</div>
        {pays.map((row, index) => (
          <div key={index} className="sl-prow">
            <div className="sl-mini"><Sym id={row.symbol} size={42} /></div>
            <span style={{ fontSize: 14, color: "var(--muted)", flex: 1 }}>{row.rule}</span>
            <b className="dsp" style={{ fontSize: 24, color: "var(--y)" }}>{row.mult}</b>
          </div>
        ))}
        <div style={{ marginTop: "auto", fontSize: 13, color: "var(--muted)", padding: "0 6px", lineHeight: 1.35 }}>
          Une seule ligne paie : celle du milieu. Trois 7 remportent aussi la cagnotte. Mêmes règles et mêmes probabilités que /casino slots.
        </div>
      </div>

      <div style={{ position: "absolute", left: 0, right: 0, top: 624, display: "flex", alignItems: "center", justifyContent: "center", gap: 16, zIndex: 30 }}>
        <button className="btn btn-g sl-stepb" onClick={() => step(-1)} disabled={busy} aria-label="Diminuer la mise">−</button>
        <div className="pill" style={{ height: 56, minWidth: 140, justifyContent: "center", padding: "0 18px" }}>
          <span className="tag">Mise</span>
          <span className="dsp" style={{ fontSize: 28, color: "var(--y)" }}>{fmt(bet)}</span>
        </div>
        <button className="btn btn-g sl-stepb" onClick={() => step(1)} disabled={busy} aria-label="Augmenter la mise">+</button>
        <button className="btn btn-g" onClick={max} disabled={busy}>MAX</button>
        <button className="btn btn-y lg" style={{ minWidth: 250 }} onClick={spin} disabled={busy || poor}>{phase === "spin" ? "ÇA TOURNE…" : poor ? "PLUS DE JETONS" : "TOURNER"}</button>
      </div>

      {phase === "result" && (tier === "big" || tier === "jp") && (
        <div style={{ position: "absolute", inset: 0, zIndex: 55, pointerEvents: "none" }} key={`conf-${view.spin?.id}`}>
          {(tier === "jp" ? CONFETTI : CONFETTI.slice(0, 26)).map((piece, index) => (
            <i key={index} className={`cf ${piece.k}`} style={{ left: `${piece.left}%`, animationDelay: `${piece.delay}s`, animationDuration: `${piece.dur}s`, background: piece.color, width: piece.w, height: piece.h }} />
          ))}
        </div>
      )}
      {phase === "result" && (tier === "big" || tier === "jp") && (
        <div className="resw" key={`big-${view.spin?.id}`}>
          <div className="rays" />
          <div className={`sl-bt dsp${tier === "jp" ? "" : " mid"}`}>{tier === "jp" ? "JACKPOT !" : "GROS GAIN !"}</div>
          <div className="sl-bs dsp">+{fmt(won)}</div>
        </div>
      )}
    </div>
  );
}
