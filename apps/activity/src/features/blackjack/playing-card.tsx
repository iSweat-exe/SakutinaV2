import type { CardView } from "@sakutina/activity-protocol";

const RED = new Set(["♥", "♦"]);

export function PlayingCard({
  card,
  down,
  anim,
  ml,
  z,
  large,
  back,
}: {
  card: CardView;
  down: boolean;
  anim: string;
  ml: number;
  z: number;
  large?: boolean;
  back?: string;
}) {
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
