import { useCallback, useRef, useState } from "react";

import type { AdventureActionType, AdventureReply } from "@sakutina/activity-protocol";
import { describeFailure } from "./failures.ts";
import { useAdventure } from "./adventure-context.tsx";

/**
 * Runs player actions one at a time: while one is in flight a second click does nothing (the server also refuses a flood).
 * A refusal becomes a red message; a success is handed back for the screen to show.
 */
export function useAction() {
  const { notify } = useAdventure();
  const [busy, setBusy] = useState(false);
  const flying = useRef(false);

  const run = useCallback(
    async <T extends AdventureActionType>(
      call: () => Promise<AdventureReply<T>>,
    ): Promise<Extract<AdventureReply<T>, { ok: true }> | null> => {
      if (flying.current) return null;

      flying.current = true;
      setBusy(true);

      try {
        const reply = await call();

        if (!reply.ok) {
          notify(describeFailure(reply), "bad");

          return null;
        }

        return reply as Extract<AdventureReply<T>, { ok: true }>;
      } finally {
        flying.current = false;
        setBusy(false);
      }
    },
    [notify],
  );

  return { busy, run };
}
