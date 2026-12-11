import { BIG_CONFETTI } from "@/shared/lib/confetti.ts";
import { fmt, remainingMs } from "@/shared/lib/format.ts";
import { useEnterGame } from "@/shared/hooks/use-enter-game.ts";
import { useErrorToast } from "@/shared/hooks/use-error-toast.ts";
import { useTick } from "@/shared/hooks/use-tick.ts";
import type { PokerView } from "@sakutina/activity-protocol";
import type { Connection } from "@/shared/net/socket.ts";
import { Coin } from "@/shared/ui/coin.tsx";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { GameHeader } from "@/shared/ui/game-header.tsx";
import { Pill } from "@/shared/ui/wallet-pill.tsx";
import { ConnectionToast, Toast } from "@/shared/ui/toast.tsx";
import { ActionBar } from "./action-bar.tsx";
import { handName, preflopHint } from "./hands.ts";
import { spotFor } from "./layout.ts";
import { Bust, BuyIn } from "./overlays.tsx";
import { EmptyCard, PokerCard } from "./poker-card.tsx";
import { Seat } from "./seat.tsx";
import { useRaise } from "./use-raise.ts";

type Props = Readonly<{ connection: Connection; onBack: () => void; spectator?: boolean }>;

export function PokerScreen({ connection, onBack, spectator = false }: Props) {
  const { poker, send } = connection;

  useEnterGame(send, spectator);

  if (!poker) return null;

  return <PokerBody view={poker} connection={connection} onBack={onBack} spectator={spectator} />;
}

const CONFETTI_FROM = 300;

function PokerBody({
  view,
  connection,
  onBack,
  spectator,
}: {
  view: PokerView;
  connection: Connection;
  onBack: () => void;
  spectator: boolean;
}) {
  const { pokerAt, send, error, errorAt, online } = connection;
  const shownError = useErrorToast(error, errorAt);

  // The 15 s clock moves between the server's messages.
  useTick();

  const mine = view.seats.find((seat) => seat.memberId === view.you);
  const inHand = view.phase !== "wait";
  const myTurn = view.turn === view.you && view.phase === "hand";
  const currentBet = Math.max(0, ...view.seats.map((seat) => seat.bet));
  const raise = useRaise(view, myTurn, currentBet);
  const remaining = remainingMs(view.deadline, pokerAt);
  const progress = view.deadline ? Math.max(0, Math.round((remaining / view.deadline.durationMs) * 100)) : 0;
  const winners = view.phase === "handend" ? view.seats.filter((seat) => (seat.won ?? 0) > 0) : [];
  const leadHand = winners.find((seat) => seat.hand)?.hand ?? null;
  const youWon = mine?.won ?? 0;
  const turnName = view.turn ? view.seats.find((seat) => seat.memberId === view.turn)?.name : undefined;
  const bust = !spectator && mine !== undefined && mine.stack === 0 && view.phase !== "hand" && !mine.waiting;
  const buying = !spectator && !view.seated;

  const hint = (() => {
    if (!mine || !inHand || mine.cards.length === 0) return buying ? "Choisis ton tapis" : "";
    if (mine.folded) return "Tu t'es couché";

    const rating = view.mine ? handName(view.mine) : preflopHint(mine.cards);

    return rating ? `Ta main : ${rating}` : "";
  })();
  const leaveText = !mine ? "" : mine.leaving ? "Je reste (annuler)" : view.phase === "hand" ? "Quitter après la main" : "Quitter la table";

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <GameHeader
        title="POKER"
        level={view.level}
        wallet={view.balance ?? 0}
        onBack={onBack}
        center={
          <div className="dsp" style={{ fontSize: 18, color: "var(--muted)", textAlign: "center", lineHeight: 1.3 }}>
            Blinds {view.blinds.small} / {view.blinds.big} · Texas Hold'em
            <br />
            Rake {view.rake.percent} % (max {view.rake.cap}) · pas de rake sans flop
          </div>
        }
        beforeWallet={
          mine && (
            <>
              <div className="dsp" style={{ fontSize: 16, color: "var(--muted)" }}>
                À la table
              </div>
              <Pill value={mine.stack} />
            </>
          )
        }
      />
      <ConnectionToast online={online} />
      <div className="pk-oval" />

      <div className="pk-potd">
        {inHand && view.pot > 0 && (
          <>
            <Coin size={18} stroke={3.5} inner={6} />
            <span>Pot {fmt(view.pot)}</span>
          </>
        )}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 288, display: "flex", justifyContent: "center", gap: 10, zIndex: 5 }}>
        {Array.from({ length: 5 }, (_, index) => {
          const card = view.board[index];

          return (
            <div key={index} style={{ position: "relative", width: 74, height: 104 }}>
              {card ? <PokerCard key={`${view.hand}-${index}`} card={card} size="lg" anim="flip" /> : <EmptyCard />}
            </div>
          );
        })}
      </div>
      {winners.length > 0 && (
        <div key={view.hand} className="pk-msg">
          {winners.map((seat) => `${seat.memberId === view.you ? "Tu gagnes" : `${seat.name} gagne`} ${fmt(seat.won!)}`).join(" · ")}
          <small>
            {[leadHand ? handName(leadHand) : "", view.rakeTaken ? `Rake ${view.rakeTaken}` : ""].filter(Boolean).join("  ·  ")}
          </small>
        </div>
      )}

      {view.seats.map((seat, index) => (
        <Seat
          key={seat.memberId}
          seat={seat}
          spot={spotFor(index, view.seats.length)}
          first={index === 0}
          mine={seat.memberId === view.you}
          hand={view.hand}
          inHand={inHand}
          acting={view.phase === "hand" && seat.acting}
        />
      ))}

      <ActionBar
        hint={hint}
        myTurn={myTurn}
        progress={progress}
        urgent={remaining < 5_000}
        waiting={view.phase === "hand" && !myTurn && turnName ? `À ${turnName} de parler…` : ""}
        toCall={view.toCall}
        stack={mine?.stack ?? 0}
        currentBet={currentBet}
        raise={raise}
        bigBlind={view.blinds.big}
        leaveText={leaveText}
        onLeave={() => send({ type: "poker_leave" })}
        onFold={() => send({ type: "poker_fold" })}
        onCall={() => send({ type: "poker_call" })}
        onRaise={() => send({ type: "poker_raise", to: raise.amount })}
      />

      {buying && <BuyIn view={view} onSit={(amount) => send({ type: "poker_sit", amount })} onBack={onBack} />}
      {bust && <Bust view={view} onRebuy={(amount) => send({ type: "poker_sit", amount })} onLeave={() => send({ type: "poker_leave" })} />}
      {youWon >= CONFETTI_FROM && (
        <div key={`conf-${view.hand}`}>
          <Confetti pieces={BIG_CONFETTI} />
        </div>
      )}
      {shownError && <Toast>{shownError}</Toast>}
    </div>
  );
}
