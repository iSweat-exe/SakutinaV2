import "@fontsource/lilita-one/400.css";
import "@fontsource-variable/nunito";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { useCosmetics } from "./cosmetics.ts";
import { connect, type Session } from "./discord.ts";
import { Home } from "./Home.tsx";
import { Lobby } from "./Lobby.tsx";
import { text } from "./messages.ts";
import { Profile } from "./Profile.tsx";
import { Results, type RoundResult } from "./Results.tsx";
import { RouletteScreen } from "./Roulette.tsx";
import { SlotsScreen } from "./Slots.tsx";
import { Stage } from "./Stage.tsx";
import { useGame } from "./socket.ts";
import { TableScreen } from "./Table.tsx";
import "./game.css";
import "./roulette.css";
import "./slots.css";
import "./extra.css";

// The client id is public; the secret never reaches the browser.
const CLIENT_ID = import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined;

type Screen = "home" | "lobby" | "table" | "roulette" | "slots" | "results" | "profile";

function Game({ session }: { session: Session }) {
  const connection = useGame(session.token);
  const { hall, table, send } = connection;
  const [screen, setScreen] = useState<Screen>("home");
  const [last, setLast] = useState<RoundResult | null>(null);
  const { equipped, equip } = useCosmetics(hall?.level?.level ?? 0);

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
    setScreen("home");
  };

  if (!hall || !table) {
    return <Stage><div className="g"><p className="dsp" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 32 }}>{text.connecting}</p></div></Stage>;
  }

  return (
    <Stage>
      <div className="g">
        {screen === "home" && <Home connection={connection} onLobby={() => setScreen("lobby")} onProfile={() => setScreen("profile")} />}
        {screen === "lobby" && (
          <Lobby
            connection={connection}
            onCancel={() => {
              send({ type: "unvote" });
              setScreen("home");
            }}
            onJoin={() => setScreen(hall.game === "roulette" ? "roulette" : hall.game === "slots" ? "slots" : "table")}
          />
        )}
        {screen === "table" && <TableScreen connection={connection} equipped={equipped} onBack={goHome} onResults={() => setScreen("results")} />}
        {screen === "roulette" && <RouletteScreen connection={connection} onBack={goHome} />}
        {screen === "slots" && <SlotsScreen connection={connection} onBack={goHome} />}
        {screen === "results" && <Results result={last} ranking={table.ranking} you={table.you} wallet={table.balance ?? 0} onLounge={goHome} onNext={() => setScreen("table")} />}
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
