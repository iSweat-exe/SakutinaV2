import { useEffect, useMemo, useRef, useState } from "react";

import type { CardView, Reaction, SeatView, TableView } from "@sakutina/activity-protocol";
import { find, type Equipped } from "./cosmetics.ts";
import { errors } from "./messages.ts";
import type { Connection } from "./socket.ts";
import { Avatar, Back, Coin, DENOMINATIONS, LevelBadge, Photo, Tag, WalletPill, chipRing, fmt, percentOf } from "./ui.tsx";

/** Seat anchors of the design, left to right. */
const POS = [
  { x: 210, y: 304, sc: 0.9 },
  { x: 480, y: 322, sc: 1.04 },
  { x: 800, y: 322, sc: 0.9 },
  { x: 1070, y: 304, sc: 0.9 },
] as const;

const EMOJIS: readonly (readonly [Reaction, string])[] = [
  ["🔥", "feu"],
  ["😂", "rire"],
  ["😭", "pleurs"],
  ["👏", "bravo"],
  ["💀", "mort de rire"],
  ["🤑", "jackpot"],
];

const RED = new Set(["♥", "♦"]);
const CONFETTI_COLORS = ["#ffcf3f", "#ff4f8b", "#3fd8ff", "#8b4dff", "#ffffff", "#3be07a"];

/** Same numbers every time: the confetti must not jump when the screen re-renders. */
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

/** The dealer wears the bot's profile picture; the drawn face stays underneath as a fallback while it loads or when it fails. */
function DealerPhoto() {
  return (
    <>
      <svg width="100%" height="100%" viewBox="0 0 80 80" aria-label="Croupier">
        <rect width="80" height="80" fill="#ffcf3f" />
        <circle cx="40" cy="38" r="22" fill="#ffe0bd" stroke="#170b38" strokeWidth="3" />
        <path d="M18 34c2-18 42-18 44 0-8-8-36-8-44 0Z" fill="#170b38" />
        <circle cx="32" cy="40" r="2.6" fill="#170b38" />
        <circle cx="48" cy="40" r="2.6" fill="#170b38" />
        <path d="M32 49q8 6 16 0" fill="none" stroke="#170b38" strokeWidth="3" strokeLinecap="round" />
        <path d="M30 62l10 8 10-8" fill="#ff4f8b" stroke="#170b38" strokeWidth="3" strokeLinejoin="round" />
      </svg>
      <Photo id="bot" />
    </>
  );
}

function totalOf(cards: readonly CardView[]): number {
  let total = 0;
  let aces = 0;

  for (const card of cards) {
    if (!card) continue;

    if (card.rank === "A") {
      total += 11;
      aces += 1;
    } else if ("JQK".includes(card.rank) || card.rank === "10") {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }

  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }

  return total;
}

function stackOf(bet: number, override?: string): { c: string; bgo: string; y: number }[] {
  let rest = bet;
  const colors: string[] = [];

  for (const [value, color] of DENOMINATIONS) {
    while (rest >= value && colors.length < 7) {
      colors.push(override ?? color);
      rest -= value;
    }
  }

  return colors.map((c, index) => ({ c, bgo: chipRing(c), y: 12 + index * 5 }));
}

function PlayingCard({ card, down, anim, ml, z, large, back }: { card: CardView; down: boolean; anim: string; ml: number; z: number; large?: boolean; back?: string }) {
  return (
    <div className={`card${large ? " lg" : ""}${down ? " down" : ""} ${anim}`} style={{ marginLeft: ml, zIndex: z }}>
      <div className="ci">
        <div className={`cface${card && RED.has(card.suit) ? " r" : ""}`}>
          <b className="rk">{card?.rank ?? ""}</b>
          <span className="st">{card?.suit ?? ""}</span>
          <span className="big">{card?.suit ?? ""}</span>
        </div>
        <div className="cback" style={back ? { background: back } : undefined} />
      </div>
    </div>
  );
}

/**
 * The server settles the dealer's hand in one go; the screen plays it back (flip, then one card at a time) so a
 * round reads like at a real table. Joining a table that is already finished shows the result at once.
 */
function useDealerReveal(table: TableView): Readonly<{ visible: number; flipped: boolean; settled: boolean }> {
  const [stage, setStage] = useState<number>(-1);
  const previous = useRef<TableView["phase"] | null>(null);
  const dealerLength = table.dealer.length;

  useEffect(() => {
    const was = previous.current;

    previous.current = table.phase;

    if (table.phase !== "finished") {
      setStage(-1);

      return;
    }

    // Joined an already finished round: no replay.
    if (was === null || was === "finished") {
      setStage((current) => (current === -1 ? dealerLength + 2 : current));

      return;
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 700;

    setStage(0);
    timers.push(setTimeout(() => setStage(1), at));

    for (let extra = 0; extra < Math.max(0, dealerLength - 2); extra++) {
      at += 900;
      timers.push(setTimeout(() => setStage(2 + extra), at));
    }

    timers.push(setTimeout(() => setStage(dealerLength + 2), at + 800));

    return () => timers.forEach(clearTimeout);
  }, [table.phase, table.round, dealerLength]);

  const settled = table.phase === "finished" && stage >= dealerLength + 2;
  const flipped = table.phase !== "finished" ? false : stage >= 1;
  const visible = table.phase !== "finished" ? dealerLength : stage <= 1 ? Math.min(2, dealerLength) : Math.min(dealerLength, stage + 1);

  return { visible, flipped, settled };
}

type Fx = "none" | "win" | "bj";

export function TableScreen({
  connection,
  equipped,
  onBack,
  onResults,
  spectator = false,
}: {
  connection: Connection;
  equipped: Equipped;
  onBack: () => void;
  onResults: () => void;
  spectator?: boolean;
}) {
  const { table, tableAt, send, error, reactions, online } = connection;

  if (!table) return null;

  return <TableBody table={table} tableAt={tableAt} send={send} error={error} reactions={reactions} online={online} equipped={equipped} onBack={onBack} onResults={onResults} spectator={spectator} />;
}

function TableBody({
  table,
  tableAt,
  send,
  error,
  reactions,
  online,
  equipped,
  onBack,
  onResults,
  spectator,
}: Pick<Connection, "send" | "error" | "reactions" | "online"> & { table: TableView; tableAt: number; equipped: Equipped; onBack: () => void; onResults: () => void; spectator: boolean }) {
  const { seats, you, limits } = table;
  const me = seats.find((seat) => seat.memberId === you);
  const wallet = table.balance ?? 0;
  const reveal = useDealerReveal(table);
  const [bet, setBet] = useState(0);
  const lastBet = useRef(Math.max(limits.min, 25));
  const [fx, setFx] = useState<Fx>("none");
  const [shake, setShake] = useState(0);
  const [flash, setFlash] = useState(0);
  const [levelUp, setLevelUp] = useState<number | null>(null);
  const [shownError, setShownError] = useState<string | null>(null);
  const [shoe, setShoe] = useState(0);
  const triedSit = useRef<number>(-1);
  const felt = find("felt", equipped.felt);
  const back = find("backs", equipped.backs);
  const chip = find("chips", equipped.chips);
  const frame = find("frames", equipped.frames);
  const chipOverride = equipped.chips === "rose" ? undefined : chip.c;
  const myTurn = table.phase === "playing" && table.turn === you;
  // A spectator's view is the followed player's: that player is not "me", and my skins are not theirs.
  const self = spectator ? null : you;
  const settled = reveal.settled;

  // Being on this screen puts the player at the table; leaving it (Salon) releases an idle seat.
  useEffect(() => {
    if (!spectator) send({ type: "enter" });
  }, [send, spectator]);

  // Take a free seat as soon as a betting window is open; one attempt per round so a full table never loops.
  useEffect(() => {
    if (!spectator && table.phase === "betting" && !me && triedSit.current !== table.round) {
      triedSit.current = table.round;
      send({ type: "sit" });
    }
  }, [spectator, table.phase, table.round, me, send]);

  useEffect(() => {
    if (table.phase === "betting") setBet(0);
  }, [table.phase, table.round]);

  useEffect(() => {
    if (me && me.bet > 0) lastBet.current = me.bet;
  }, [me?.bet]);

  // Each card dealt shakes the shoe.
  const cardCount = seats.reduce((sum, seat) => sum + seat.hand.length, 0) + table.dealer.length;

  useEffect(() => {
    setShoe((n) => n + 1);
  }, [cardCount]);

  const bust = me?.status === "bust";

  useEffect(() => {
    if (bust) {
      setShake((n) => (n % 2) + 1);
      setFlash((n) => (n % 2) + 1);
    }
  }, [bust, table.round]);

  const outcome = settled ? (me?.outcome ?? null) : null;

  useEffect(() => {
    if (outcome === "blackjack" || outcome === "win") {
      setFx(outcome === "blackjack" ? "bj" : "win");

      const timer = setTimeout(() => setFx("none"), 3_600);

      return () => clearTimeout(timer);
    }

    setFx("none");
  }, [outcome, table.round]);

  const level = table.level?.level ?? null;
  const knownLevel = useRef<number | null>(null);

  useEffect(() => {
    if (level === null) return;

    if (knownLevel.current !== null && level > knownLevel.current) {
      setLevelUp(level);

      const timer = setTimeout(() => setLevelUp(null), 3_600);

      knownLevel.current = level;

      return () => clearTimeout(timer);
    }

    knownLevel.current = level;
  }, [level]);

  useEffect(() => {
    if (!error) return;

    setShownError(errors[error]);

    const timer = setTimeout(() => setShownError(null), 2_800);

    return () => clearTimeout(timer);
  }, [error, tableAt]);

  const isBroke = !spectator && table.phase === "betting" && table.balance !== null && table.balance < limits.min && (!me || me.bet === 0);
  const isBet = table.phase === "betting" && !!me && me.status === "betting" && !isBroke;
  const isSettle = settled;
  const betToPlace = bet > 0 ? bet : Math.min(lastBet.current, wallet, limits.max);
  const canBet = betToPlace >= limits.min && betToPlace <= wallet;
  const canDouble = myTurn && me?.hand.length === 2 && wallet >= me.bet;

  const waitText = useMemo(() => {
    if (table.phase === "betting") return me ? "En attente des mises" : "Tu regardes depuis la tribune";
    if (table.phase === "playing") return `Au tour de ${seats.find((seat) => seat.memberId === table.turn)?.name ?? "…"}`;

    return "Le croupier joue";
  }, [table.phase, table.turn, me, seats]);

  const dealerCards: readonly CardView[] = table.dealer.slice(0, reveal.visible).map((card, index) => (table.phase === "finished" && index === 1 && !reveal.flipped ? null : card));
  const dealerDown = dealerCards.some((card) => card === null);
  const dealerUp = dealerCards.filter((card): card is NonNullable<CardView> => card !== null);
  const dealerTotal = totalOf(dealerUp);
  const dealerActing = table.phase === "finished" && !settled;
  const timerShown = table.deadline && (table.deadline.kind !== "turn" || myTurn) && (table.deadline.kind !== "bet" || isBet || (!!me && me.status === "ready"));
  const remaining = table.deadline ? Math.max(0, table.deadline.remainingMs - (Date.now() - tableAt)) : 0;
  const bench = table.bench;

  const positionOf = (memberId: string): { x: number; y: number } => {
    const index = seats.findIndex((seat) => seat.memberId === memberId);
    const pos = POS[index];

    return pos ? { x: pos.x, y: pos.y } : { x: 90, y: 90 };
  };

  const confetti = fx === "bj" ? CONFETTI : CONFETTI.slice(0, 26);

  return (
    <div className={`${shake ? `shk${shake}` : ""}`} style={{ position: "absolute", inset: 0 }}>
      <div style={{ position: "absolute", left: 24, top: 16, right: 24, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 40 }}>
        <button className="btn btn-g sm keep" onClick={onBack}>
          <Back />
          Salon
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="logo" style={{ fontSize: 34 }}>BLACKJACK</div>
          <Tag>Manche {table.round}</Tag>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {table.level && <LevelBadge level={table.level.level} percent={percentOf(table.level)} />}
          <WalletPill value={wallet} />
        </div>
      </div>

      {!online && (
        <div className="toast" style={{ background: "var(--p)", fontSize: 24 }} role="status">
          Connexion perdue, reconnexion…
        </div>
      )}

      {bench.length > 0 && (
        <div style={{ position: "absolute", left: 30, top: 84, zIndex: 20, display: "flex", alignItems: "center", gap: 10 }}>
          <div className="bench">
            {bench.slice(0, 3).map((member) => (
              <Avatar key={member.memberId} id={member.memberId} name={member.name} size={38} font={16} />
            ))}
          </div>
          <span className="tag" style={{ gap: 6 }}>
            <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
              <path d="M1 6c2-3.5 4.5-5 7-5s5 1.500 7 5c-2 3.500-4.500 5-7 5S3 9.500 1 6Z" fill="none" stroke="#d6c8ff" strokeWidth="1.8" />
              <circle cx="8" cy="6" r="2.2" fill="#d6c8ff" />
            </svg>
            {bench.length} en tribune
          </span>
        </div>
      )}

      <div className="felt" style={equipped.felt === "emeraude" ? undefined : { background: felt.bg }} />

      <div className={`shoe sh${shoe % 2}`}>
        <svg width="110" height="96" viewBox="0 0 110 96" aria-hidden="true">
          <rect x="6" y="30" width="98" height="60" rx="14" fill="#8b4dff" stroke="#170b38" strokeWidth="4" />
          <rect x="6" y="30" width="98" height="16" rx="8" fill="#b79bff" opacity=".5" />
          <rect x="18" y="14" width="64" height="30" rx="6" fill="#ff4f8b" stroke="#170b38" strokeWidth="4" transform="rotate(-6 50 30)" />
          <rect x="26" y="8" width="64" height="30" rx="6" fill="#fffdf5" stroke="#170b38" strokeWidth="4" transform="rotate(4 58 22)" />
          <circle cx="82" cy="68" r="10" fill="#ffcf3f" stroke="#170b38" strokeWidth="3.5" />
        </svg>
      </div>

      <div style={{ position: "absolute", left: 0, right: 0, top: 78, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, zIndex: 7 }}>
        <div className={`dav${dealerActing ? " dact" : ""}`}>
          <DealerPhoto />
        </div>
        <Tag>Croupier</Tag>
      </div>
      <div style={{ position: "absolute", left: 520, top: 196, width: 240, height: 112, zIndex: 6, display: "flex", justifyContent: "center", alignItems: "flex-end" }}>
        <div className="hand" style={{ width: 240 }}>
          {dealerCards.map((card, index) => (
            <PlayingCard key={index} card={card} down={card === null} anim="cdD" ml={index === 0 ? 0 : -42} z={index + 1} large back={equipped.backs === "bonbon" ? undefined : back.bg} />
          ))}
          {dealerCards.length > 0 && (
            <div className={`tot${dealerTotal > 21 ? " bad" : ""} tp${dealerCards.length % 2}`} style={{ right: -6 }}>
              {dealerTotal}{dealerDown ? " +?" : ""}
            </div>
          )}
        </div>
      </div>

      {seats.map((seat, index) => (
        <Seat
          key={seat.memberId}
          seat={seat}
          index={index}
          me={seat.memberId === self}
          active={table.phase === "playing" && table.turn === seat.memberId}
          settled={settled}
          localBet={seat.memberId === self && isBet ? bet : null}
          chipColor={seat.memberId === self ? chipOverride : undefined}
          back={equipped.backs === "bonbon" ? undefined : back.bg}
          frame={seat.memberId === self && equipped.frames !== "none" ? frame : null}
          finished={table.phase === "finished"}
        />
      ))}

      {reactions.map((reaction) => {
        const at = positionOf(reaction.memberId);

        return (
          <div key={reaction.id} className="react" style={{ left: at.x - 20 + (reaction.id % 3) * 14, top: at.y + 10 }}>
            {reaction.emoji}
          </div>
        );
      })}

      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 104, zIndex: 30, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: 12, paddingBottom: 18 }}>
        {timerShown && table.deadline && (
          <div className="tbar tb0" key={`${table.deadline.kind}-${tableAt}`}>
            <i style={{ animationDuration: `${table.deadline.durationMs / 1_000}s`, animationDelay: `${-(table.deadline.durationMs - remaining) / 1_000}s` }} />
          </div>
        )}
        {isBet && (
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {[...DENOMINATIONS].reverse().map(([value, color]) => {
              const shown = chipOverride ?? color;

              return (
                <button key={value} className="chipbtn" disabled={bet + value > wallet || bet + value > limits.max} onClick={() => setBet((current) => current + value)} aria-label={`Ajouter ${value} à la mise`}>
                  <span className="chipd" style={{ background: chipRing(shown) }}>
                    <i style={{ background: shown }} />
                    <b>{value}</b>
                  </span>
                </button>
              );
            })}
            <button className="btn btn-g sm" onClick={() => setBet(0)} aria-label="Effacer la mise">Effacer</button>
            <button className="btn btn-y lg" disabled={!canBet} onClick={() => send({ type: "bet", amount: betToPlace })}>
              MISER <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{fmt(betToPlace)}</span>
            </button>
          </div>
        )}
        {myTurn && (
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <button className="btn btn-c lg" onClick={() => send({ type: "hit" })}>TIRER</button>
            <button className="btn btn-p lg" onClick={() => send({ type: "stand" })}>RESTER</button>
            <button className="btn btn-y lg" disabled={!canDouble} onClick={() => send({ type: "double" })}>DOUBLER ×2</button>
          </div>
        )}
        {isBroke && (
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div className="dsp" style={{ fontSize: 26, WebkitTextStroke: "6px var(--ink)", paintOrder: "stroke fill" }}>Tu n'as plus de jetons</div>
            <button className="btn btn-y keep" onClick={onBack}>Retour au salon</button>
          </div>
        )}
        {isSettle && (
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <button className="btn btn-g sm" onClick={onResults}>Classement</button>
            <button className="btn btn-y lg" disabled>
              MANCHE SUIVANTE · {Math.max(1, Math.ceil(remaining / 1_000))} s
            </button>
          </div>
        )}
        {!isBet && !myTurn && !isBroke && !isSettle && (
          <div className="dsp" style={{ fontSize: 26, height: 72, display: "flex", alignItems: "center", gap: 12, WebkitTextStroke: "6px var(--ink)", paintOrder: "stroke fill" }}>
            {waitText} <span className="waitdots"><i /><i /><i /></span>
          </div>
        )}
      </div>

      <div style={{ position: "absolute", right: 22, bottom: 16, zIndex: 35, display: "grid", gridTemplateColumns: "repeat(3,46px)", gap: 8 }}>
        {EMOJIS.map(([emoji, label]) => (
          <button key={emoji} className="rbtn" onClick={() => send({ type: "react", emoji })} aria-label={`Réaction ${label}`}>{emoji}</button>
        ))}
      </div>

      {flash > 0 && <div key={flash} className={`fl${flash}`} />}
      {fx !== "none" && (
        <div style={{ position: "absolute", inset: 0, zIndex: 55, pointerEvents: "none" }}>
          {confetti.map((piece, index) => (
            <i key={index} className={`cf ${piece.k}`} style={{ left: `${piece.left}%`, animationDelay: `${piece.delay}s`, animationDuration: `${piece.dur}s`, background: piece.color, width: piece.w, height: piece.h }} />
          ))}
        </div>
      )}
      {fx === "bj" && (
        <div className="bjwrap">
          <div className="rays" />
          <div className="bjtxt dsp">BLACKJACK!</div>
          <div className="bjsub dsp">3 pour 2 !</div>
        </div>
      )}
      {levelUp !== null && (
        <div className="lvl-ov">
          <div className="rg" />
          <div className="rg" />
          <div className="rg" />
          <div className="lv dsp stroke">NIVEAU {levelUp} !</div>
        </div>
      )}
      {isBroke && (
        <div className="broke-ov" style={{ position: "absolute", left: 0, right: 0, top: 330, zIndex: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, pointerEvents: "none" }}>
          <div className="sad" style={{ position: "relative", width: 120, height: 120 }}>
            <svg width="120" height="120" viewBox="0 0 120 120" aria-label="Jeton triste">
              <circle cx="60" cy="60" r="54" fill="#d6c8ff" stroke="#170b38" strokeWidth="6" />
              <circle cx="60" cy="60" r="44" fill="none" stroke="#9a86e0" strokeWidth="8" strokeDasharray="12 10" />
              <circle cx="60" cy="60" r="34" fill="#ece6ff" stroke="#170b38" strokeWidth="4" />
              <ellipse cx="48" cy="56" rx="5" ry="7" fill="#170b38" />
              <ellipse cx="72" cy="56" rx="5" ry="7" fill="#170b38" />
              <path d="M44 46l12 4M76 46l-12 4" stroke="#170b38" strokeWidth="4" strokeLinecap="round" />
              <path d="M48 80Q60 70 72 80" fill="none" stroke="#170b38" strokeWidth="4.5" strokeLinecap="round" />
            </svg>
            <svg className="tear" style={{ position: "absolute", left: 30, top: 68 }} width="16" height="22" viewBox="0 0 16 22" aria-hidden="true">
              <path d="M8 1Q15 11 13 15a6 6 0 0 1-10 0Q1 11 8 1Z" fill="#3fd8ff" stroke="#170b38" strokeWidth="2.5" />
            </svg>
          </div>
          <div className="dsp stroke" style={{ fontSize: 54, lineHeight: 1 }}>Plus un jeton !</div>
          <div style={{ fontSize: 20, color: "var(--muted)" }}>Tu regardes la suite depuis la tribune.</div>
        </div>
      )}
      {shownError && <div className="toast" style={{ background: "var(--p)", fontSize: 26 }} role="alert">{shownError}</div>}
    </div>
  );
}

function Seat({
  seat,
  index,
  me,
  active,
  settled,
  finished,
  localBet,
  chipColor,
  back,
  frame,
}: {
  seat: SeatView;
  index: number;
  me: boolean;
  active: boolean;
  settled: boolean;
  finished: boolean;
  localBet: number | null;
  chipColor: string | undefined;
  back: string | undefined;
  frame: { bg?: string; sh?: string } | null;
}) {
  const pos = POS[index];

  if (!pos) return null;

  const bet = localBet ?? seat.bet;
  const total = seat.total;
  const bust = seat.status === "bust";
  const stamp = bust
    ? { text: "BUST", cls: "busted" }
    : seat.status === "blackjack" || (settled && seat.outcome === "blackjack")
      ? { text: "BLACKJACK!", cls: "gold" }
      : settled && seat.outcome === "win"
        ? { text: "GAGNÉ", cls: "win" }
        : settled && seat.outcome === "push"
          ? { text: "ÉGALITÉ", cls: "push" }
          : settled && seat.outcome === "lose"
            ? { text: "PERDU", cls: "lose" }
            : null;
  const tag = finished ? "" : seat.status === "ready" ? "MISE" : seat.status === "stood" ? "RESTE" : "";
  const net = settled ? seat.net : null;
  const stack = stackOf(bet, chipColor);

  return (
    <div className={`seat${active ? " act" : ""}`} style={{ left: pos.x - 120, top: pos.y, transform: `scale(${pos.sc})` }}>
      {active && <div className="arrow" />}
      <div className="hand">
        {seat.hand.map((card, cardIndex) => (
          <PlayingCard key={cardIndex} card={card} down={false} anim={`cd${index}`} ml={cardIndex === 0 ? 0 : -34} z={cardIndex + 1} back={back} />
        ))}
        {total !== null && <div className={`tot${total > 21 ? " bad" : total === 21 ? " gold" : ""} tp${seat.hand.length % 2}`}>{total}</div>}
        {stamp && <div className={`stamp ${stamp.cls}`}>{stamp.text}</div>}
        {net !== null && net !== undefined && <div className={`dlt ${net > 0 ? "pos" : net < 0 ? "neg" : "zero"}`}>{net > 0 ? "+" : ""}{fmt(net)}</div>}
      </div>
      <div className={`spot${bet > 0 ? " on" : ""}`}>
        {stack.map((piece, pieceIndex) => (
          <div key={pieceIndex} className="chipd" style={{ background: piece.bgo, bottom: piece.y }}>
            <i style={{ background: piece.c }} />
          </div>
        ))}
        {bet > 0 && <div className="amt">{fmt(bet)}</div>}
      </div>
      <div className={`plate${me ? " me" : ""}`}>
        {frame ? (
          <div className="ringav" style={{ width: 52, height: 52, background: frame.bg, boxShadow: frame.sh, flex: "none" }}>
            <Avatar id={seat.memberId} name={seat.name} size={44} font={20} />
          </div>
        ) : (
          <Avatar id={seat.memberId} name={seat.name} size={44} font={20} />
        )}
        <div className="pn">
          <b>{seat.name}{me ? " (toi)" : ""}</b>
          <span className="pw">
            <Coin size={18} stroke={3.5} inner={6} />
            {seat.wallet === null ? "—" : fmt(seat.wallet)}
          </span>
        </div>
        {tag && <div className="stag">{tag}</div>}
      </div>
    </div>
  );
}
