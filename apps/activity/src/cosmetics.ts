import { useCallback, useState } from "react";

export type Slot = "backs" | "chips" | "felt" | "frames";

export type Cosmetic = Readonly<{
  id: string;
  name: string;
  bg?: string;
  c?: string;
  sh?: string;
  anim?: string;
  /** Unlocks by itself at this level. */
  lvl?: number;
  /** Sold for coins: there is no shop on the server yet, so these stay locked. */
  price?: number;
}>;

export const CATALOG: Readonly<Record<Slot, readonly Cosmetic[]>> = {
  backs: [
    { id: "bonbon", name: "Bonbon", bg: "repeating-linear-gradient(45deg,#ff4f8b 0 7px,#ff9cc0 7px 14px)" },
    { id: "neon", name: "Néon", bg: "repeating-linear-gradient(0deg,#170b38 0 6px,#3fd8ff 6px 10px)" },
    { id: "galaxie", name: "Galaxie", bg: "radial-gradient(circle at 30% 30%,#b79bff,#2a1766 62%)" },
    { id: "damier", name: "Damier", bg: "conic-gradient(#ffcf3f 25%,#170b38 0 50%,#ffcf3f 0 75%,#170b38 0) 0 0/20px 20px", price: 800 },
    { id: "lave", name: "Lave", bg: "repeating-radial-gradient(circle at 50% 120%,#ff4f8b 0 10px,#ff9a3d 10px 20px)", lvl: 15 },
    { id: "dore", name: "Doré", bg: "repeating-linear-gradient(135deg,#ffcf3f 0 8px,#fff1a8 8px 16px)", price: 5000 },
  ],
  chips: [
    { id: "rose", name: "Bonbon", c: "#ff4f8b" },
    { id: "menthe", name: "Menthe", c: "#3be07a" },
    { id: "glace", name: "Glace", c: "#3fd8ff" },
    { id: "raisin", name: "Raisin", c: "#8b4dff", price: 600 },
    { id: "citron", name: "Citron", c: "#ffe15c", lvl: 14 },
    { id: "onyx", name: "Onyx", c: "#3a2a66", price: 3000 },
  ],
  felt: [
    { id: "emeraude", name: "Émeraude", bg: "radial-gradient(ellipse at 50% 30%,#1fd3a0,#0b8a69)" },
    { id: "nuit", name: "Nuit", bg: "radial-gradient(ellipse at 50% 30%,#7a4ff0,#3a1d85)" },
    { id: "cerise", name: "Cerise", bg: "radial-gradient(ellipse at 50% 30%,#ff5d86,#b3173f)" },
    { id: "ocean", name: "Océan", bg: "radial-gradient(ellipse at 50% 30%,#4cc3ff,#1766b8)", price: 900 },
    { id: "sunset", name: "Couchant", bg: "radial-gradient(ellipse at 50% 30%,#ffb04c,#e5214b)", lvl: 13 },
    { id: "pistache", name: "Pistache", bg: "radial-gradient(ellipse at 50% 30%,#c9f27a,#4fae3a)", price: 1500 },
  ],
  frames: [
    { id: "none", name: "Aucun", bg: "transparent", sh: "none" },
    { id: "or", name: "Or", bg: "#ffcf3f", sh: "0 0 0 4px #170b38" },
    { id: "neonf", name: "Néon", bg: "#3fd8ff", sh: "0 0 0 4px #170b38,0 0 26px #3fd8ff", price: 700 },
    { id: "flammes", name: "Flammes", bg: "conic-gradient(#ff4f8b,#ff9a3d,#ffcf3f,#ff4f8b)", sh: "0 0 0 4px #170b38", lvl: 10, anim: "spin 3s linear infinite" },
    { id: "arcen", name: "Arc-en-ciel", bg: "conic-gradient(#ff4f8b,#ffcf3f,#3be07a,#3fd8ff,#8b4dff,#ff4f8b)", sh: "0 0 0 4px #170b38", price: 2500 },
    { id: "couronne", name: "Royal", bg: "repeating-conic-gradient(#ffcf3f 0 15deg,#fff1a8 15deg 30deg)", sh: "0 0 0 4px #170b38", price: 6000 },
  ],
};

export const SLOT_LABELS: Readonly<Record<Slot, string>> = { backs: "Dos de cartes", chips: "Jetons", felt: "Tapis", frames: "Cadres" };

export type Equipped = Readonly<Record<Slot, string>>;

const DEFAULTS: Equipped = { backs: "bonbon", chips: "rose", felt: "emeraude", frames: "none" };
const STORAGE_KEY = "sakutina.cosmetics";

/** Free items, and the ones the member's level has unlocked. Priced items need the shop, which does not exist yet. */
export const isOwned = (item: Cosmetic, level: number): boolean => item.price === undefined && (item.lvl === undefined || level >= item.lvl);

export function find(slot: Slot, id: string): Cosmetic {
  return CATALOG[slot].find((item) => item.id === id) ?? CATALOG[slot][0]!;
}

function load(): Equipped {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Equipped>) };
  } catch {
    return DEFAULTS;
  }
}

/**
 * What the player wears. It lives in this browser only (the server keeps no cosmetics yet), so it shows on this
 * player's own screen and nobody else sees it.
 */
export function useCosmetics(level: number): Readonly<{ equipped: Equipped; equip: (slot: Slot, id: string) => void }> {
  const [stored, setStored] = useState<Equipped>(load);
  // A level can only grow, but a stale choice (storage edited by hand) must never wear a locked item.
  const equipped = Object.fromEntries(
    (Object.keys(CATALOG) as Slot[]).map((slot) => {
      const item = find(slot, stored[slot]);

      return [slot, isOwned(item, level) ? item.id : DEFAULTS[slot]];
    }),
  ) as Equipped;

  const equip = useCallback((slot: Slot, id: string) => {
    setStored((current) => {
      const next = { ...current, [slot]: id };

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage can be blocked inside the iframe: the choice then only lasts for this session.
      }

      return next;
    });
  }, []);

  return { equipped, equip };
}
