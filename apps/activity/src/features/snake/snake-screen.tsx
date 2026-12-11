import type { SnakeView } from "@sakutina/activity-protocol";
import { useEnterGame } from "@/shared/hooks/use-enter-game.ts";
import { useErrorToast } from "@/shared/hooks/use-error-toast.ts";
import type { Connection } from "@/shared/net/socket.ts";
import { ConnectionToast, Toast } from "@/shared/ui/toast.tsx";
import { BetPanel } from "./bet-panel.tsx";
import { Board } from "./board.tsx";
import { FinalPanel } from "./final-panel.tsx";
import { IconSprites } from "./icons.tsx";
import { InventoryBar } from "./inventory-bar.tsx";
import { Countdown, Notice, RoundEnd } from "./overlays.tsx";
import { PlayerBar } from "./player-bar.tsx";
import { FeedPanel, LegendPanel } from "./side-panels.tsx";
import { useSnakeKeys } from "./use-snake-keys.ts";

type Props = Readonly<{ connection: Connection; onBack: () => void; spectator?: boolean }>;

export function SnakeScreen({ connection, onBack, spectator = false }: Props) {
  const { snake, send } = connection;

  useEnterGame(send, spectator);

  if (!snake) return null;

  return <SnakeBody view={snake} connection={connection} onBack={onBack} spectator={spectator} />;
}

function SnakeBody({
  view,
  connection,
  onBack,
  spectator,
}: {
  view: SnakeView;
  connection: Connection;
  onBack: () => void;
  spectator: boolean;
}) {
  const { send, error, errorAt, online } = connection;
  const me = view.players.find((player) => player.memberId === view.you) ?? null;
  const playing = view.phase === "play" || view.phase === "roundend" || view.phase === "count";
  const toast = useErrorToast(error, errorAt);

  useSnakeKeys(!spectator && me !== null && me.alive && view.phase === "play", send);

  const nameOf = (id: string | null): string => (id ? (view.players.find((player) => player.memberId === id)?.name ?? "Joueur") : "");

  return (
    <div className="sn-root" style={{ position: "absolute", inset: 0 }}>
      <IconSprites />
      <PlayerBar view={view} playing={playing} />
      <FeedPanel view={view} />
      <Board view={view} />

      {me && !me.alive && view.phase === "play" && <Notice>Tu es éliminé : tu regardes la fin de la manche</Notice>}
      {!spectator && !me && view.phase !== "bet" && <Notice>Une partie est en cours : tu joues la prochaine</Notice>}

      <LegendPanel />
      <InventoryBar view={view} me={me} onBack={onBack} />

      <ConnectionToast online={online} />
      {toast && <Toast>{toast}</Toast>}

      {view.phase === "bet" && <BetPanel view={view} send={send} spectator={spectator} onBack={onBack} />}
      {view.phase === "count" && view.count !== null && <Countdown count={view.count} />}
      {view.phase === "roundend" && view.roundResult && <RoundEnd result={view.roundResult} winnerName={nameOf(view.roundResult.winner)} />}
      {view.phase === "final" && view.final && <FinalPanel view={view} send={send} spectator={spectator} onBack={onBack} />}
    </div>
  );
}
