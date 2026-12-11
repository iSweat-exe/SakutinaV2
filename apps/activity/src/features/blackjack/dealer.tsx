import type { CardView, TableView } from "@sakutina/activity-protocol";
import { Photo } from "@/shared/ui/avatar.tsx";
import { Tag } from "@/shared/ui/tag.tsx";
import { totalOf } from "./hand.ts";
import { PlayingCard } from "./playing-card.tsx";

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

export function DealerFace({ acting }: { acting: boolean }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 78,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        zIndex: 7,
      }}
    >
      <div className={`dav${acting ? " dact" : ""}`}>
        <DealerPhoto />
      </div>
      <Tag>Croupier</Tag>
    </div>
  );
}

/** The dealer's cards as the reveal has played them so far; the hole card stays face down until the flip. */
export function DealerHand({
  table,
  visible,
  flipped,
  back,
}: {
  table: TableView;
  visible: number;
  flipped: boolean;
  back: string | undefined;
}) {
  const cards: readonly CardView[] = table.dealer
    .slice(0, visible)
    .map((card, index) => (table.phase === "finished" && index === 1 && !flipped ? null : card));
  const faceDown = cards.some((card) => card === null);
  const total = totalOf(cards);

  return (
    <div
      style={{
        position: "absolute",
        left: 520,
        top: 196,
        width: 240,
        height: 112,
        zIndex: 6,
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-end",
      }}
    >
      <div className="hand" style={{ width: 240 }}>
        {cards.map((card, index) => (
          <PlayingCard key={index} card={card} down={card === null} anim="cdD" ml={index === 0 ? 0 : -42} z={index + 1} large back={back} />
        ))}
        {cards.length > 0 && (
          <div className={`tot${total > 21 ? " bad" : ""} tp${cards.length % 2}`} style={{ right: -6 }}>
            {total}
            {faceDown ? " +?" : ""}
          </div>
        )}
      </div>
    </div>
  );
}
