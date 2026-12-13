import { createContext, useContext } from "react";

import { find, wornBy, type Equipped } from "@/shared/lib/cosmetics.ts";

type Looks = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** What every connected player wears, as the server relayed it. */
export const LooksContext = createContext<Looks>({});

/** The skins of one player, ready to draw. A missing or unknown item shows the default. */
export function useSkin(memberId: string) {
  const worn: Equipped = wornBy(useContext(LooksContext)[memberId]);

  return {
    frame: worn.frames === "none" ? null : find("frames", worn.frames),
    back: worn.backs === "bonbon" ? undefined : find("backs", worn.backs).bg,
    chip: worn.chips === "rose" ? undefined : find("chips", worn.chips).c,
  };
}
