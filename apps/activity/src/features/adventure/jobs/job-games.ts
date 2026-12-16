import type { ComponentType } from "react";

import { FarmScreen } from "./farm-screen.tsx";
import { FishingScreen } from "./fishing-screen.tsx";

/** The screen that plays each profession. A profession without an entry here is listed, unlocked and traded, but not played. */
export const JOB_GAMES: Readonly<Record<string, ComponentType<{ onBack: () => void }>>> = {
  farming: FarmScreen,
  fishing: FishingScreen,
};
