"use client";

import { useState, useTransition } from "react";
import type { SocialResult } from "@/app/servers/[guildId]/social/actions";
type Notice = Readonly<{ tone: "ok" | "error"; text: string }>;
import type { SocialActionName } from "@/lib/panel-db/social/social-schema";

/** How each action reads in the panel; the command is `/interact <name>`. */
export const ACTION_LABELS: Record<SocialActionName, string> = {
  hug: "Hug",
  cuddle: "Cuddle",
  sleep: "Sleep with someone",
  confused: "Confused",
  blush: "Blush",
  think: "Think",
  highfive: "High five",
  bite: "Bite",
  shocked: "Shocked",
  bleh: "Bleh",
  bored: "Bored",
  nya: "Nya",
  pat: "Pat",
  angry: "Angry",
  kiss: "Kiss",
  handshake: "Handshake",
  cry: "Cry",
  lappillow: "Lap pillow",
  blowkiss: "Blow a kiss",
  waifu: "Claim as waifu",
  laugh: "Laugh",
  thumbsup: "Thumbs up",
  shake: "Shake",
  yawn: "Yawn",
};

/**
 * Runs a server action in a transition and keeps its outcome as a message. `done` says what happened on success;
 * the action's own message says why not.
 */
export function useSocialAction() {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);

  function run<T>(action: () => Promise<SocialResult<T>>, onDone: (data: T) => void, done: string) {
    setNotice(null);
    start(async () => {
      const result = await action();

      if (result.ok) {
        onDone(result.data);
        setNotice({ tone: "ok", text: done });
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    });
  }

  return { pending, notice, run, clear: () => setNotice(null) };
}
