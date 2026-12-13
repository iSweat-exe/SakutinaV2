import { useCallback, useState } from "react";

import { readJson, writeJson } from "@/shared/lib/storage.ts";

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
  /** Sold for coins: the server records the purchase (`owned`). Must match `domain/casino/cosmetics.ts`. */
  price?: number;
  /** Only in the shop of the people who develop the bot, who own it for free. */
  dev?: true;
}>;

export const CATALOG: Readonly<Record<Slot, readonly Cosmetic[]>> = {
  backs: [
    { id: "bonbon", name: "Bonbon", bg: "repeating-linear-gradient(45deg,#ff4f8b 0 7px,#ff9cc0 7px 14px)" },
    { id: "neon", name: "Néon", bg: "repeating-linear-gradient(0deg,#170b38 0 6px,#3fd8ff 6px 10px)" },
    { id: "galaxie", name: "Galaxie", bg: "radial-gradient(circle at 30% 30%,#b79bff,#2a1766 62%)" },
    { id: "damier", name: "Damier", bg: "conic-gradient(#ffcf3f 25%,#170b38 0 50%,#ffcf3f 0 75%,#170b38 0) 0 0/20px 20px", price: 800 },
    { id: "lave", name: "Lave", bg: "repeating-radial-gradient(circle at 50% 120%,#ff4f8b 0 10px,#ff9a3d 10px 20px)", lvl: 15 },
    { id: "dore", name: "Doré", bg: "repeating-linear-gradient(135deg,#ffcf3f 0 8px,#fff1a8 8px 16px)", price: 5000 },
    {
      id: "dev-prisme",
      name: "Prisme",
      bg: "conic-gradient(from 45deg,#7c3aed,#f0abfc,#3fd8ff,#c084fc,#7c3aed)",
      dev: true,
    },
  ],
  chips: [
    { id: "rose", name: "Bonbon", c: "#ff4f8b" },
    { id: "menthe", name: "Menthe", c: "#3be07a" },
    { id: "glace", name: "Glace", c: "#3fd8ff" },
    { id: "raisin", name: "Raisin", c: "#8b4dff", price: 600 },
    { id: "citron", name: "Citron", c: "#ffe15c", lvl: 14 },
    { id: "onyx", name: "Onyx", c: "#3a2a66", price: 3000 },
    { id: "dev-violet", name: "Améthyste", c: "#c084fc", dev: true },
  ],
  felt: [
    { id: "emeraude", name: "Émeraude", bg: "radial-gradient(ellipse at 50% 30%,#1fd3a0,#0b8a69)" },
    { id: "nuit", name: "Nuit", bg: "radial-gradient(ellipse at 50% 30%,#7a4ff0,#3a1d85)" },
    { id: "cerise", name: "Cerise", bg: "radial-gradient(ellipse at 50% 30%,#ff5d86,#b3173f)" },
    { id: "ocean", name: "Océan", bg: "radial-gradient(ellipse at 50% 30%,#4cc3ff,#1766b8)", price: 900 },
    { id: "sunset", name: "Couchant", bg: "radial-gradient(ellipse at 50% 30%,#ffb04c,#e5214b)", lvl: 13 },
    { id: "pistache", name: "Pistache", bg: "radial-gradient(ellipse at 50% 30%,#c9f27a,#4fae3a)", price: 1500 },
    { id: "dev-aurore", name: "Aurore", bg: "radial-gradient(ellipse at 50% 30%,#c084fc,#4c1d95 70%,#1e1b4b)", dev: true },
  ],
  frames: [
    { id: "none", name: "Aucun", bg: "transparent", sh: "none" },
    { id: "or", name: "Or", bg: "#ffcf3f", sh: "0 0 0 4px #170b38" },
    { id: "neonf", name: "Néon", bg: "#3fd8ff", sh: "0 0 0 4px #170b38,0 0 26px #3fd8ff", price: 700 },
    {
      id: "flammes",
      name: "Flammes",
      bg: "conic-gradient(#ff4f8b,#ff9a3d,#ffcf3f,#ff4f8b)",
      sh: "0 0 0 4px #170b38",
      lvl: 10,
      anim: "spin 3s linear infinite",
    },
    {
      id: "arcen",
      name: "Arc-en-ciel",
      bg: "conic-gradient(#ff4f8b,#ffcf3f,#3be07a,#3fd8ff,#8b4dff,#ff4f8b)",
      sh: "0 0 0 4px #170b38",
      price: 2500,
    },
    {
      id: "couronne",
      name: "Royal",
      bg: "repeating-conic-gradient(#ffcf3f 0 15deg,#fff1a8 15deg 30deg)",
      sh: "0 0 0 4px #170b38",
      price: 6000,
    },
    {
      id: "dev-code",
      name: "Violet dev",
      bg: "conic-gradient(#7c3aed,#f0abfc,#a855f7,#7c3aed)",
      sh: "0 0 0 4px #170b38,0 0 26px #a855f7",
      anim: "spin 3s linear infinite",
      dev: true,
    },
  ],
};

export const SLOT_LABELS: Readonly<Record<Slot, string>> = { backs: "Dos de cartes", chips: "Jetons", felt: "Tapis", frames: "Cadres" };

export type Equipped = Readonly<Record<Slot, string>>;

const DEFAULTS: Equipped = { backs: "bonbon", chips: "rose", felt: "emeraude", frames: "none" };
const STORAGE_KEY = "sakutina.cosmetics";

/** What another player wears, as the server relayed it; anything missing or unknown shows the default. */
export function wornBy(look: Readonly<Record<string, string>> | undefined): Equipped {
  return Object.fromEntries(
    (Object.keys(CATALOG) as Slot[]).map((slot) => {
      const id = look?.[slot];

      return [slot, id !== undefined && CATALOG[slot].some((item) => item.id === id) ? id : DEFAULTS[slot]];
    }),
  ) as Equipped;
}

/** Key of an item in `owned` (the server's `slot:id`). */
export const keyOf = (slot: Slot, id: string): string => `${slot}:${id}`;

/** Free items, the ones the level unlocked, and the bought or developer ones the server lists in `owned`. */
export function isOwned(slot: Slot, item: Cosmetic, level: number, owned: readonly string[]): boolean {
  if (item.price !== undefined || item.dev) return owned.includes(keyOf(slot, item.id));

  return item.lvl === undefined || level >= item.lvl;
}

/** What a member sees in the shop: the developer items only show to developers. */
export const shopItems = (slot: Slot, developer: boolean): readonly Cosmetic[] => CATALOG[slot].filter((item) => !item.dev || developer);

export function find(slot: Slot, id: string): Cosmetic {
  return CATALOG[slot].find((item) => item.id === id) ?? CATALOG[slot][0]!;
}

const load = (): Equipped => ({ ...DEFAULTS, ...(readJson(STORAGE_KEY) as Partial<Equipped>) });

/**
 * What the player wears. The server keeps what is owned; the choice lives in this browser only, so it shows on this
 * player's own screen and nobody else sees it.
 */
export function useCosmetics(
  level: number,
  owned: readonly string[],
): Readonly<{ equipped: Equipped; equip: (slot: Slot, id: string) => void }> {
  const [stored, setStored] = useState<Equipped>(load);
  // A level can only grow, but a stale choice (storage edited by hand) must never wear a locked item.
  const equipped = Object.fromEntries(
    (Object.keys(CATALOG) as Slot[]).map((slot) => {
      const item = find(slot, stored[slot]);

      return [slot, isOwned(slot, item, level, owned) ? item.id : DEFAULTS[slot]];
    }),
  ) as Equipped;

  const equip = useCallback((slot: Slot, id: string) => {
    setStored((current) => {
      const next = { ...current, [slot]: id };

      writeJson(STORAGE_KEY, next);

      return next;
    });
  }, []);

  return { equipped, equip };
}
