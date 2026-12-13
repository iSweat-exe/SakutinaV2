import { useMemo } from "react";

import type { TableView } from "@sakutina/activity-protocol";
import { BIG_CONFETTI, SMALL_CONFETTI } from "@/shared/lib/confetti.ts";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { GameHeader } from "@/shared/ui/game-header.tsx";
import { Tag } from "@/shared/ui/tag.tsx";
import { ConnectionToast, Toast } from "@/shared/ui/toast.tsx";
import { remainingMs } from "@/shared/lib/format.ts";
import { useErrorToast } from "@/shared/hooks/use-error-toast.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { find, wornBy, type Equipped } from "@/shared/lib/cosmetics.ts";
import { Bench } from "./bench.tsx";
import { DealerFace, DealerHand } from "./dealer.tsx";
import { FloatingReactions, ReactionButtons } from "./reactions.tsx";
import { Seat } from "./seat.tsx";
import { BetControls, BrokeControls, SettledControls, TurnControls, WaitingLabel } from "./table-controls.tsx";
import { BlackjackBanner, BrokeOverlay, LevelUpOverlay, Shoe } from "./table-overlays.tsx";
import { useBetSlip } from "./use-bet-slip.ts";
import { useDealerReveal } from "./use-dealer-reveal.ts";
import { useRoundEffects } from "./use-round-effects.ts";
import { useTableSeating } from "./use-table-seating.ts";

type TableScreenProps = Readonly<{
  connection: Connection;
  equipped: Equipped;
  onBack: () => void;
  onResults: () => void;
  spectator?: boolean;
}>;

export function TableScreen({ connection, equipped, onBack, onResults, spectator = false }: TableScreenProps) {
  const { table } = connection;

  if (!table) return null;

  return (
    <TableBody connection={connection} table={table} equipped={equipped} onBack={onBack} onResults={onResults} spectator={spectator} />
  );
}

function TableBody({
  connection,
  table,
  equipped,
  onBack,
  onResults,
  spectator,
}: Omit<TableScreenProps, "spectator"> & { table: TableView; spectator: boolean }) {
  const { tableAt, send, error, errorAt, reactions, online, looks } = connection;
  const { seats, you, limits } = table;
  const me = seats.find((seat) => seat.memberId === you);
  const wallet = table.balance ?? 0;
  const reveal = useDealerReveal(table);
  const settled = reveal.settled;
  const slip = useBetSlip(table, me, wallet);
  const effects = useRoundEffects(table, me, settled);
  const shownError = useErrorToast(error, errorAt);

  useTableSeating(table, me, send, spectator);

  // The player's own skins; a spectator's view is the followed player's, which is not "me", so none applies.
  const felt = find("felt", equipped.felt);
  const frame = find("frames", equipped.frames);
  const cardBack = equipped.backs === "bonbon" ? undefined : find("backs", equipped.backs).bg;
  const chipColor = equipped.chips === "rose" ? undefined : find("chips", equipped.chips).c;
  const self = spectator ? null : you;
  // The other players' skins come from the server, which only relays what each of them may wear.
  const skinOf = (memberId: string) => {
    const worn = wornBy(looks[memberId]);

    return {
      chipColor: worn.chips === "rose" ? undefined : find("chips", worn.chips).c,
      back: worn.backs === "bonbon" ? undefined : find("backs", worn.backs).bg,
      frame: worn.frames === "none" ? null : find("frames", worn.frames),
    };
  };

  const myTurn = table.phase === "playing" && table.turn === you;
  const isBroke = !spectator && table.phase === "betting" && table.balance !== null && table.balance < limits.min && (!me || me.bet === 0);
  const isBet = table.phase === "betting" && !!me && me.status === "betting" && !isBroke;
  const canDouble = myTurn && me?.hand.length === 2 && wallet >= me.bet;
  const dealerActing = table.phase === "finished" && !settled;

  const waitText = useMemo(() => {
    if (table.phase === "betting") return me ? "En attente des mises" : "Tu regardes depuis la tribune";
    if (table.phase === "playing") return `Au tour de ${seats.find((seat) => seat.memberId === table.turn)?.name ?? "…"}`;

    return "Le croupier joue";
  }, [table.phase, table.turn, me, seats]);

  const timerShown =
    table.deadline &&
    (table.deadline.kind !== "turn" || myTurn) &&
    (table.deadline.kind !== "bet" || isBet || (!!me && me.status === "ready"));
  const remaining = remainingMs(table.deadline, tableAt);

  return (
    <div className={effects.shake ? `shk${effects.shake}` : ""} style={{ position: "absolute", inset: 0 }}>
      <GameHeader title="BLACKJACK" gap={12} extra={<Tag>Manche {table.round}</Tag>} level={table.level} wallet={wallet} onBack={onBack} />
      <ConnectionToast online={online} />
      <Bench members={table.bench} />

      <div className="felt" style={equipped.felt === "emeraude" ? undefined : { background: felt.bg }} />
      <Shoe shake={effects.shoe} />
      <DealerFace acting={dealerActing} />
      <DealerHand table={table} visible={reveal.visible} flipped={reveal.flipped} back={cardBack} />

      {seats.map((seat, index) => (
        <Seat
          key={seat.memberId}
          seat={seat}
          index={index}
          me={seat.memberId === self}
          active={table.phase === "playing" && table.turn === seat.memberId}
          settled={settled}
          localBet={seat.memberId === self && isBet ? slip.bet : null}
          chipColor={seat.memberId === self ? chipColor : skinOf(seat.memberId).chipColor}
          back={seat.memberId === self ? cardBack : skinOf(seat.memberId).back}
          frame={seat.memberId === self ? (equipped.frames !== "none" ? frame : null) : skinOf(seat.memberId).frame}
          finished={table.phase === "finished"}
        />
      ))}

      <FloatingReactions reactions={reactions} seats={seats} />

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 104,
          zIndex: 30,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 12,
          paddingBottom: 18,
        }}
      >
        {timerShown && table.deadline && (
          <div className="tbar tb0" key={`${table.deadline.kind}-${tableAt}`}>
            <i
              style={{
                animationDuration: `${table.deadline.durationMs / 1_000}s`,
                animationDelay: `${-(table.deadline.durationMs - remaining) / 1_000}s`,
              }}
            />
          </div>
        )}
        {isBet && (
          <BetControls
            chipColor={chipColor}
            canAdd={slip.canAdd}
            onAdd={slip.add}
            onClear={slip.clear}
            amount={slip.amount}
            canBet={slip.canBet}
            onBet={() => send({ type: "bet", amount: slip.amount })}
          />
        )}
        {myTurn && (
          <TurnControls
            canDouble={canDouble}
            onHit={() => send({ type: "hit" })}
            onStand={() => send({ type: "stand" })}
            onDouble={() => send({ type: "double" })}
          />
        )}
        {isBroke && <BrokeControls onBack={onBack} />}
        {settled && <SettledControls secondsLeft={Math.max(1, Math.ceil(remaining / 1_000))} onResults={onResults} />}
        {!isBet && !myTurn && !isBroke && !settled && <WaitingLabel text={waitText} />}
      </div>

      <ReactionButtons send={send} />

      {effects.flash > 0 && <div key={effects.flash} className={`fl${effects.flash}`} />}
      {effects.fx !== "none" && <Confetti pieces={effects.fx === "bj" ? BIG_CONFETTI : SMALL_CONFETTI} />}
      {effects.fx === "bj" && <BlackjackBanner />}
      {effects.levelUp !== null && <LevelUpOverlay level={effects.levelUp} />}
      {isBroke && <BrokeOverlay />}
      {shownError && <Toast>{shownError}</Toast>}
    </div>
  );
}
