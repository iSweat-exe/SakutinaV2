import type { SeatView } from "@sakutina/activity-protocol";
import type { Connection } from "@/shared/net/socket.ts";
import { REACTIONS, reactionOrigin } from "./layout.ts";

export function ReactionButtons({ send }: { send: Connection["send"] }) {
  return (
    <div
      style={{ position: "absolute", right: 22, bottom: 16, zIndex: 35, display: "grid", gridTemplateColumns: "repeat(3,46px)", gap: 8 }}
    >
      {REACTIONS.map(([emoji, label]) => (
        <button key={emoji} className="rbtn" onClick={() => send({ type: "react", emoji })} aria-label={`Réaction ${label}`}>
          {emoji}
        </button>
      ))}
    </div>
  );
}

/** Emoji sent by the room, rising from the seat of whoever sent them. */
export function FloatingReactions({ reactions, seats }: { reactions: Connection["reactions"]; seats: readonly SeatView[] }) {
  return reactions.map((reaction) => {
    const at = reactionOrigin(seats.findIndex((seat) => seat.memberId === reaction.memberId));

    return (
      <div key={reaction.id} className="react" style={{ left: at.x - 20 + (reaction.id % 3) * 14, top: at.y + 10 }}>
        {reaction.emoji}
      </div>
    );
  });
}
