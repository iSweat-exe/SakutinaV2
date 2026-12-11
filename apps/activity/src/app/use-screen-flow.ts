import { useEffect, useRef, useState } from "react";

import type { GameId } from "@sakutina/activity-protocol";
import type { Connection } from "@/shared/net/socket.ts";
import { screenOf, type Screen } from "./screens.ts";

/**
 * Which screen is showing, and the moves between them. Watching is read-only: `confirmed` waits for the server's
 * answer so a refused `watch` never leaves a dead screen, and a game that closes under a spectator (the last player left)
 * sends them back to the lounge.
 */
export function useScreenFlow({ hall, send, error, errorAt }: Pick<Connection, "hall" | "send" | "error" | "errorAt">) {
  const [screen, setScreen] = useState<Screen>("home");
  const [spectating, setSpectating] = useState(false);
  const confirmed = useRef(false);
  const watchSentAt = useRef(0);
  const serverWatching = hall !== null && hall.watching !== null;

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
    if (spectating && error === "no_game" && errorAt >= watchSentAt.current) {
      setSpectating(false);
      setScreen("home");
    }
  }, [spectating, error, errorAt]);

  const goHome = () => {
    send({ type: "back" });
    setSpectating(false);
    setScreen("home");
  };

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

  const cancelLobby = () => {
    send({ type: "unvote" });
    setScreen("home");
  };

  return { screen, setScreen, spectating, goHome, watch, solo, join, cancelLobby };
}
