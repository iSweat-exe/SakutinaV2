import "@fontsource/lilita-one/400.css";
import "@fontsource-variable/nunito";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import type { GameId } from "@sakutina/activity-protocol";
import { useCosmetics } from "./cosmetics.ts";
import { connect, type Session } from "./discord.ts";
import { Home } from "./Home.tsx";
import { Lobby } from "./Lobby.tsx";
import { text } from "./messages.ts";
import { Profile } from "./Profile.tsx";
import { Results, type RoundResult } from "./Results.tsx";
import { Settings } from "./Settings.tsx";
import { useMusic } from "./music.ts";
import { effectiveVolume, useSettings } from "./settings.ts";
import { RouletteScreen } from "./Roulette.tsx";
import { SlotsScreen } from "./Slots.tsx";
import { SnakeScreen } from "./Snake.tsx";
import { Stage } from "./Stage.tsx";
import { useGame } from "./socket.ts";
import { TableScreen } from "./Table.tsx";
import "./game.css";
import "./roulette.css";
import "./slots.css";
import "./snake.css";
import "./extra.css";
import "./settings.css";

// The client id is public; the secret never reaches the browser.
const CLIENT_ID = import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined;

type Screen = "home" | "lobby" | "table" | "roulette" | "slots" | "snake" | "results" | "profile" | "settings";
type GameScreen = "table" | "roulette" | "slots" | "snake";

const screenOf = (game: GameId | null): GameScreen => (game === "roulette" ? "roulette" : game === "slots" ? "slots" : game === "snake" ? "snake" : "table");

function Game({ session }: { session: Session }) {
  const connection = useGame(session.token);
  const { hall, table, send } = connection;
  const [screen, setScreen] = useState<Screen>("home");
  const [last, setLast] = useState<RoundResult | null>(null);
  const { equipped, equip } = useCosmetics(hall?.level?.level ?? 0);
  const settings = useSettings();
  useMusic(effectiveVolume(settings.values, "music"));
  // Watching a game read-only. `confirmed` waits for the server's answer so a refused `watch` never leaves a dead screen.
  const [spectating, setSpectating] = useState(false);
  const confirmed = useRef(false);
  const watchSentAt = useRef(0);
  const serverWatching = hall !== null && hall.watching !== null;

  // The last settled round, kept for the results screen once the table has moved on to the next one.
  const seen = useRef(-1);

  useEffect(() => {
    if (!table || table.phase !== "finished" || seen.current === table.round) return;

    const me = table.seats.find((seat) => seat.memberId === table.you);

    if (!me) return;

    seen.current = table.round;
    setLast({ round: table.round, outcome: me.outcome, net: me.net ?? 0, walletAfter: table.balance ?? 0, level: table.level });
  }, [table]);

  const goHome = () => {
    send({ type: "back" });
    setSpectating(false);
    setScreen("home");
  };

  // The game closed under a spectator (the last player left): back to the lounge.
  useEffect(() => {
    if (!spectating) {
      confirmed.current = false;
    } else if (serverWatching) {
      confirmed.current = true;
    } else if (confirmed.current) {
      confirmed.current = false;
      setSpectating(false);
      setScreen("home");
    }
  }, [spectating, serverWatching]);

  // A refused `watch` (nobody plays there any more) shows the toast of the lounge, not an empty game screen.
  useEffect(() => {
    if (spectating && connection.error === "no_game" && connection.errorAt >= watchSentAt.current) {
      setSpectating(false);
      setScreen("home");
    }
  }, [spectating, connection.error, connection.errorAt]);

  const watch = (memberId?: string) => {
    watchSentAt.current = Date.now();
    send(memberId ? { type: "watch", memberId } : { type: "watch" });
    setSpectating(true);
    setScreen(screenOf(hall?.game ?? null));
  };

  const solo = (game: GameId) => {
    send({ type: "solo", game });
    setScreen(screenOf(game));
  };

  const join = () => {
    setSpectating(false);
    setScreen(screenOf(hall?.game ?? null));
  };

  const watched = hall?.watching?.target ? hall.members.find((member) => member.memberId === hall.watching?.target) : undefined;

  if (!hall || !table) {
    return <Stage><div className="g"><p className="dsp" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 32 }}>{text.connecting}</p></div></Stage>;
  }

  return (
    <Stage>
      <div className={`g${spectating ? " spectate" : ""}${settings.values.reduceMotion ? " reduce-motion" : ""}${settings.values.shake ? "" : " no-shake"}${settings.values.confetti ? "" : " no-confetti"}`}>
        {screen === "home" && <Home connection={connection} onLobby={() => setScreen("lobby")} onProfile={() => setScreen("profile")} onSettings={() => setScreen("settings")} onSolo={solo} onWatch={watch} />}
        {screen === "lobby" && (
          <Lobby
            connection={connection}
            onCancel={() => {
              send({ type: "unvote" });
              setScreen("home");
            }}
            onJoin={join}
          />
        )}
        {screen === "table" && <TableScreen connection={connection} equipped={equipped} onBack={goHome} onResults={() => setScreen("results")} spectator={spectating} />}
        {screen === "roulette" && <RouletteScreen connection={connection} onBack={goHome} spectator={spectating} />}
        {screen === "snake" && <SnakeScreen connection={connection} onBack={goHome} spectator={spectating} />}
        {screen === "slots" && <SlotsScreen connection={connection} onBack={goHome} spectator={spectating} />}
        {spectating && screen !== "home" && (
          <div className="spectator-bar panel keep" role="status">
            <span className="dsp" style={{ fontSize: 18 }}>{watched ? `Tu regardes ${watched.name}` : "Tu regardes la partie"}</span>
            <button className="btn btn-y sm keep" onClick={join}>REJOINDRE LA PARTIE</button>
          </div>
        )}
        {screen === "results" && <Results result={last} ranking={table.ranking} you={table.you} wallet={table.balance ?? 0} onLounge={goHome} onNext={() => setScreen("table")} />}
        {screen === "settings" && <Settings settings={settings} onBack={() => setScreen("home")} />}
        {screen === "profile" && <Profile hall={hall} equipped={equipped} equip={equip} onBack={() => setScreen("home")} />}
      </div>
    </Stage>
  );
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!CLIENT_ID) {
      setError("VITE_DISCORD_CLIENT_ID n'est pas défini.");
      return;
    }

    connect(CLIENT_ID).then(setSession, (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, []);

  if (error) return <p role="alert" style={{ color: "#fff", padding: 24 }}>{error}</p>;
  if (!session) return <Stage><div className="g"><p className="dsp" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 32 }}>{text.connecting}</p></div></Stage>;

  return <Game session={session} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
