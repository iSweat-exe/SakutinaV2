import { useEffect } from "react";

import type { Connection } from "@/shared/net/socket.ts";

/** Being on a game screen puts the player in the game; a spectator never does (`enter` is what turns them into a player). */
export function useEnterGame(send: Connection["send"], spectator: boolean): void {
  useEffect(() => {
    if (!spectator) send({ type: "enter" });
  }, [send, spectator]);
}
