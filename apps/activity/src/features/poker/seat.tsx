import type { PokerSeatView } from "@sakutina/activity-protocol";
import { PlayerName } from "@/shared/ui/dev-name.tsx";
import { fmt } from "@/shared/lib/format.ts";
import { PlayerAvatar } from "@/shared/ui/avatar.tsx";
import { useSkin } from "@/shared/lib/looks.tsx";
import { Coin } from "@/shared/ui/coin.tsx";
import { actionTag } from "./hands.ts";
import type { SeatSpot } from "./layout.ts";
import { PokerCard } from "./poker-card.tsx";

type Props = Readonly<{
  seat: PokerSeatView;
  spot: SeatSpot;
  first: boolean;
  mine: boolean;
  hand: number;
  inHand: boolean;
  acting: boolean;
}>;

/** A seat: its two cards above, the pill (avatar, name, chips), the dealer button, the bet in front and the gain. */
export function Seat({ seat, spot, first, mine, hand, inHand, acting }: Props) {
  const { back } = useSkin(seat.memberId);
  const dealt = seat.cards.length > 0;
  const towards = spot.x < 640 ? -1 : 1;
  const out = seat.folded && inHand;
  const won = seat.won !== null && seat.won > 0;
  const cardsY = first ? spot.y - 82 : spot.y - 58;

  return (
    <>
      <div
        style={{
          position: "absolute",
          left: spot.x,
          top: cardsY,
          transform: "translate(-50%,-50%)",
          display: "flex",
          gap: first ? 8 : 5,
          zIndex: 6,
        }}
      >
        {dealt &&
          seat.cards.map((card, index) => (
            <PokerCard
              key={`${hand}-${index}`}
              card={card}
              size={first ? "md" : "sm"}
              folded={seat.folded}
              back={back}
              anim={`deal${hand % 2}`}
            />
          ))}
      </div>
      <div className={`pk-seat${out ? " out" : ""}${acting ? " act" : ""}${won ? " win" : ""}`} style={{ left: spot.x, top: spot.y }}>
        {inHand && seat.last && <div className="pk-ac">{actionTag(seat.last)}</div>}
        <PlayerAvatar id={seat.memberId} name={seat.name} size={40} font={18} />
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <div className="pk-nm">
            <PlayerName id={seat.memberId} name={seat.name} />
            {mine ? " (toi)" : ""}
          </div>
          <div className="pk-st">
            <Coin size={18} stroke={3.5} inner={6} />
            {fmt(seat.stack)}
          </div>
        </div>
      </div>
      {seat.dealer && (
        <div className="pk-dbtn" style={{ left: spot.x + 108 * (first ? -1 : towards), top: spot.y }}>
          D
        </div>
      )}
      {seat.bet > 0 && (
        <div className="pk-betc" style={{ left: spot.bx, top: spot.by }}>
          <Coin size={18} stroke={3.5} inner={6} />
          {fmt(seat.bet)}
        </div>
      )}
      {won && (
        <div key={hand} className="pk-fl" style={{ left: spot.x, top: spot.y - 120 }}>
          +{fmt(seat.won!)}
        </div>
      )}
    </>
  );
}
