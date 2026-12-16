import { useEffect, useState } from "react";

import { LooksContext } from "@/shared/lib/looks.tsx";
import { useCosmetics } from "@/shared/lib/cosmetics.ts";
import { DiceScreen } from "@/features/dice/dice-screen.tsx";
import { Home } from "@/features/home/home.tsx";
import { Lobby } from "@/features/lobby/lobby.tsx";
import { PokerScreen } from "@/features/poker/poker-screen.tsx";
import { Profile } from "@/features/profile/profile.tsx";
import { Results } from "@/features/results/results.tsx";
import { RouletteScreen } from "@/features/roulette/roulette-screen.tsx";
import { effectiveVolume, useSettings } from "@/features/settings/settings.ts";
import { SettingsScreen } from "@/features/settings/settings-screen.tsx";
import { SlotsScreen } from "@/features/slots/slots-screen.tsx";
import { SnakeScreen } from "@/features/snake/snake-screen.tsx";
import { TableScreen } from "@/features/blackjack/table-screen.tsx";
import { readSeenVersion, writeSeenVersion } from "@/features/whats-new/seen-version.ts";
import { WhatsNew } from "@/features/whats-new/whats-new.tsx";
import { DevelopersProvider } from "@/shared/ui/dev-name.tsx";
import { useMusic } from "@/shared/audio/music.ts";
import type { Session } from "@/shared/net/discord.ts";
import { useGame } from "@/shared/net/socket.ts";
import { Loading } from "./loading.tsx";
import { SpectatorBar } from "./spectator-bar.tsx";
import { Stage } from "./stage.tsx";
import { useLastRound } from "./use-last-round.ts";
import { useScreenFlow } from "./use-screen-flow.ts";

/** Root classes the player's display settings switch on (the CSS turns the effects off). */
const rootClass = (spectating: boolean, values: ReturnType<typeof useSettings>["values"]): string =>
  ["g", spectating && "spectate", values.reduceMotion && "reduce-motion", !values.shake && "no-shake", !values.confetti && "no-confetti"]
    .filter(Boolean)
    .join(" ");

/** The signed-in player's session: one socket, one screen at a time. */
export function GameRoot({ session, onMenu }: { session: Session; onMenu: () => void }) {
  const connection = useGame(session.token);
  const { hall, table } = connection;
  const flow = useScreenFlow(connection);
  const settings = useSettings();
  const { equipped, equip } = useCosmetics(hall?.level?.level ?? 0, connection.owned);
  const last = useLastRound(table);
  const { send: sendMessage, online, owned } = connection;
  const level = hall?.level?.level ?? 0;
  const wearing = JSON.stringify(equipped);

  // The server checks what is worn against what is owned, then shows it to the room: send again after a reconnect,
  // a purchase or a level-up, which can make an item wearable.
  useEffect(() => {
    if (online) sendMessage({ type: "equip", look: JSON.parse(wearing) as Record<string, string> });
  }, [online, sendMessage, wearing, owned, level]);
  const latest = hall?.news[0]?.version ?? null;
  // Opens by itself on the first visit after a release, and on demand from the lounge.
  const [seen, setSeen] = useState(readSeenVersion);
  const [newsOpen, setNewsOpen] = useState(false);

  useMusic(effectiveVolume(settings.values, "music"));

  if (!hall || !table) return <Loading />;

  const { screen, setScreen, spectating, goHome } = flow;
  const home = () => setScreen("home");
  const showNews = screen === "home" && hall.news.length > 0 && (newsOpen || (latest !== null && seen !== latest));
  const closeNews = () => {
    if (latest) writeSeenVersion(latest);

    setSeen(latest);
    setNewsOpen(false);
  };
  const watched = hall.watching?.target ? hall.members.find((member) => member.memberId === hall.watching?.target) : undefined;

  return (
    <Stage>
      <DevelopersProvider ids={hall.developers}>
        <LooksContext.Provider value={connection.looks}>
          <div className={rootClass(spectating, settings.values)}>
            {screen === "home" && (
              <Home
                connection={connection}
                onLobby={() => setScreen("lobby")}
                onProfile={() => setScreen("profile")}
                onSettings={() => setScreen("settings")}
                onNews={() => setNewsOpen(true)}
                onMenu={onMenu}
                onSolo={flow.solo}
                onWatch={flow.watch}
              />
            )}
            {screen === "lobby" && <Lobby connection={connection} onCancel={flow.cancelLobby} onJoin={flow.join} />}
            {screen === "table" && (
              <TableScreen
                connection={connection}
                equipped={equipped}
                onBack={goHome}
                onResults={() => setScreen("results")}
                spectator={spectating}
              />
            )}
            {screen === "roulette" && <RouletteScreen connection={connection} onBack={goHome} spectator={spectating} />}
            {screen === "snake" && <SnakeScreen connection={connection} onBack={goHome} spectator={spectating} />}
            {screen === "poker" && <PokerScreen connection={connection} onBack={goHome} spectator={spectating} />}
            {screen === "dice" && <DiceScreen connection={connection} onBack={goHome} spectator={spectating} />}
            {screen === "slots" && <SlotsScreen connection={connection} onBack={goHome} spectator={spectating} />}
            {spectating && screen !== "home" && <SpectatorBar watched={watched} onJoin={flow.join} />}
            {showNews && <WhatsNew news={hall.news} onClose={closeNews} />}
            {screen === "results" && (
              <Results
                result={last}
                ranking={table.ranking}
                you={table.you}
                wallet={table.balance ?? 0}
                onLounge={goHome}
                onNext={() => setScreen("table")}
              />
            )}
            {screen === "settings" && <SettingsScreen settings={settings} onBack={home} />}
            {screen === "profile" && (
              <Profile hall={hall} owned={connection.owned} equipped={equipped} equip={equip} send={connection.send} onBack={home} />
            )}
          </div>
        </LooksContext.Provider>
      </DevelopersProvider>
    </Stage>
  );
}
