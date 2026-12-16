import { createContext, useContext } from "react";

import type { AdventureBalance, OverviewView } from "@sakutina/activity-protocol";
import type { AdventureClient } from "@/shared/net/adventure.ts";

export type NoticeTone = "good" | "bad";

export type AdventureApi = Readonly<{
  client: AdventureClient;
  /** Wallet and currency name, kept current from every answer. */
  balance: AdventureBalance | null;
  /** Shows a short message at the top of the screen. */
  notify: (text: string, tone?: NoticeTone) => void;
  /** Asks for the summary again (levels, cooldowns) after something changed it. */
  refreshOverview: () => void;
  overview: OverviewView | null;
  /** Opens another screen of the Adventure mode. */
  go: (screen: string) => void;
}>;

export const AdventureContext = createContext<AdventureApi | null>(null);

export function useAdventure(): AdventureApi {
  const api = useContext(AdventureContext);

  if (!api) throw new Error("useAdventure outside of the Adventure mode");

  return api;
}

/** The currency name the server gave (« pièces » until the first answer). */
export const useCurrency = (): string => useAdventure().balance?.currency ?? "pièces";
