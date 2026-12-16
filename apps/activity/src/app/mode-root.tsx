import { useState } from "react";

import { AdventureRoot } from "@/features/adventure/adventure-root.tsx";
import { HomeMenu, type Mode } from "@/features/home-menu/home-menu.tsx";
import type { Session } from "@/shared/net/discord.ts";
import { GameRoot } from "./game-root.tsx";
import { Stage } from "./stage.tsx";

/**
 * What the player does in this Activity. It always opens on the menu; each mode has a way back to it. The casino keeps its
 * own socket (it joins the voice channel's tables), so leaving it for the menu closes that socket; Adventure only talks HTTP.
 */
export function ModeRoot({ session }: { session: Session }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const menu = () => setMode(null);

  if (mode === "casino") return <GameRoot session={session} onMenu={menu} />;

  return (
    <Stage>
      {mode === "adventure" ? <AdventureRoot session={session} onMenu={menu} /> : <HomeMenu session={session} onPick={setMode} />}
    </Stage>
  );
}
