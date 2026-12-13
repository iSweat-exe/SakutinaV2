import type { SeatView } from "@sakutina/activity-protocol";
import { PlayerName } from "@/shared/ui/dev-name.tsx";
import { fmt } from "@/shared/lib/format.ts";
import { CoinAmount } from "@/shared/ui/coin.tsx";
import { FramedAvatar } from "@/shared/ui/avatar.tsx";
import { chipStack } from "./hand.ts";
import { SEAT_POSITIONS } from "./layout.ts";
import { PlayingCard } from "./playing-card.tsx";

const STAMPS = {
  bust: { text: "BUST", cls: "busted" },
  blackjack: { text: "BLACKJACK!", cls: "gold" },
  win: { text: "GAGNÉ", cls: "win" },
  push: { text: "ÉGALITÉ", cls: "push" },
  lose: { text: "PERDU", cls: "lose" },
} as const;

/** The stamp over a hand: a bust or blackjack shows at once, the other outcomes only once the dealer is done. */
function stampOf(seat: SeatView, settled: boolean): (typeof STAMPS)[keyof typeof STAMPS] | null {
  if (seat.status === "bust") return STAMPS.bust;
  if (seat.status === "blackjack" || (settled && seat.outcome === "blackjack")) return STAMPS.blackjack;
  if (settled && seat.outcome && seat.outcome in STAMPS) return STAMPS[seat.outcome];

  return null;
}

type SeatProps = Readonly<{
  seat: SeatView;
  index: number;
  me: boolean;
  active: boolean;
  settled: boolean;
  finished: boolean;
  /** The bet being composed on this screen, shown on the spot before it is placed. */
  localBet: number | null;
  chipColor: string | undefined;
  back: string | undefined;
  frame: Readonly<{ bg?: string; sh?: string }> | null;
}>;

export function Seat({ seat, index, me, active, settled, finished, localBet, chipColor, back, frame }: SeatProps) {
  const pos = SEAT_POSITIONS[index];

  if (!pos) return null;

  const bet = localBet ?? seat.bet;
  const total = seat.total;
  const stamp = stampOf(seat, settled);
  const tag = finished ? "" : seat.status === "ready" ? "MISE" : seat.status === "stood" ? "RESTE" : "";
  const net = settled ? seat.net : null;
  const stack = chipStack(bet, chipColor);

  return (
    <div className={`seat${active ? " act" : ""}`} style={{ left: pos.x - 120, top: pos.y, transform: `scale(${pos.sc})` }}>
      {active && <div className="arrow" />}
      <div className="hand">
        {seat.hand.map((card, cardIndex) => (
          <PlayingCard
            key={cardIndex}
            card={card}
            down={false}
            anim={`cd${index}`}
            ml={cardIndex === 0 ? 0 : -34}
            z={cardIndex + 1}
            back={back}
          />
        ))}
        {total !== null && (
          <div className={`tot${total > 21 ? " bad" : total === 21 ? " gold" : ""} tp${seat.hand.length % 2}`}>{total}</div>
        )}
        {stamp && <div className={`stamp ${stamp.cls}`}>{stamp.text}</div>}
        {net !== null && net !== undefined && (
          <div className={`dlt ${net > 0 ? "pos" : net < 0 ? "neg" : "zero"}`}>
            {net > 0 ? "+" : ""}
            {fmt(net)}
          </div>
        )}
      </div>
      <div className={`spot${bet > 0 ? " on" : ""}`}>
        {stack.map((piece, pieceIndex) => (
          <div key={pieceIndex} className="chipd" style={{ background: piece.ring, bottom: piece.y }}>
            <i style={{ background: piece.color }} />
          </div>
        ))}
        {bet > 0 && <div className="amt">{fmt(bet)}</div>}
      </div>
      <div className={`plate${me ? " me" : ""}`}>
        <FramedAvatar id={seat.memberId} name={seat.name} size={44} font={20} frame={frame} ring={52} />
        <div className="pn">
          <b>
            <PlayerName id={seat.memberId} name={seat.name} />
            {me ? " (toi)" : ""}
          </b>
          <CoinAmount className="pw" gap={4}>
            {seat.wallet === null ? "—" : fmt(seat.wallet)}
          </CoinAmount>
        </div>
        {tag && <div className="stag">{tag}</div>}
      </div>
    </div>
  );
}
