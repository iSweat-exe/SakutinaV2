import { useEffect, useRef } from "react";

import type { SeatView, TableView } from "@sakutina/activity-protocol";
import type { Connection } from "@/shared/net/socket.ts";

/**
 * Being on this screen puts the player at the table (leaving it releases an idle seat), and a free seat is taken as
 * soon as a betting window opens. One attempt per round, so a full table never loops.
 */
export function useTableSeating(table: TableView, me: SeatView | undefined, send: Connection["send"], spectator: boolean): void {
  const triedSit = useRef(-1);

  useEffect(() => {
    if (!spectator) send({ type: "enter" });
  }, [send, spectator]);

  useEffect(() => {
    if (!spectator && table.phase === "betting" && !me && triedSit.current !== table.round) {
      triedSit.current = table.round;
      send({ type: "sit" });
    }
  }, [spectator, table.phase, table.round, me, send]);
}
