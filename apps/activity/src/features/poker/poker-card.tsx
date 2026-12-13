import type { CardView } from "@sakutina/activity-protocol";

type Size = "sm" | "md" | "lg";

const RED = new Set(["♥", "♦"]);

/** One playing card: rank top-left, big suit bottom-right; `null` is face down. */
export function PokerCard({
  card,
  size,
  folded = false,
  anim = "",
  back,
}: {
  card: CardView;
  size: Size;
  folded?: boolean;
  anim?: string;
  back?: string;
}) {
  const red = card && RED.has(card.suit);

  return (
    <div
      className={`pk-pc ${size}${red ? " red" : ""}${card ? "" : " back"}${folded ? " fold" : ""} ${anim}`}
      style={!card && back ? { background: back } : undefined}
    >
      {card && (
        <>
          <b>{card.rank}</b>
          <i>{card.suit}</i>
        </>
      )}
    </div>
  );
}

/** An empty slot of the board. */
export const EmptyCard = () => <div className="pk-pc lg empty" />;
