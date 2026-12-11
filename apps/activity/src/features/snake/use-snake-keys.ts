import { useEffect } from "react";

import type { Connection } from "@/shared/net/socket.ts";
import { KEYS } from "./constants.ts";

/** Keys go straight to the server, which is the only judge of a turn (and applies the inverted controls). */
export function useSnakeKeys(live: boolean, send: Connection["send"]): void {
  useEffect(() => {
    if (!live) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === " " || event.key === "Spacebar" || event.key === "Enter") {
        event.preventDefault();

        if (!event.repeat) send({ type: "snake_use" });

        return;
      }

      const dir = KEYS[event.key];

      if (dir === undefined) return;

      event.preventDefault();

      if (!event.repeat) send({ type: "snake_dir", dir });
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [live, send]);
}
