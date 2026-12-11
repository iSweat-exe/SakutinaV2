import { toneOf } from "./rules.ts";

export type Cell = Readonly<{ key: string; label: string; kind: string; col: string; row: string; name: string }>;

/** The layout of the design: zero, 36 numbers in three rows, the 2:1 columns, dozens and the six even-money cells. */
export const CELLS: readonly Cell[] = [
  { key: "n0", label: "0", kind: "z", col: "1", row: "1 / span 3", name: "le zéro" },
  ...Array.from({ length: 36 }, (_, i): Cell => {
    const n = i + 1;

    return {
      key: `n${n}`,
      label: `${n}`,
      kind: toneOf(n),
      col: `${2 + Math.floor((n - 1) / 3)}`,
      row: `${3 - ((n - 1) % 3)}`,
      name: `le ${n}`,
    };
  }),
  { key: "c3", label: "2:1", kind: "o", col: "14", row: "1", name: "la colonne du haut" },
  { key: "c2", label: "2:1", kind: "o", col: "14", row: "2", name: "la colonne du milieu" },
  { key: "c1", label: "2:1", kind: "o", col: "14", row: "3", name: "la colonne du bas" },
  { key: "d1", label: "1re douzaine", kind: "o", col: "2 / span 4", row: "4", name: "la première douzaine" },
  { key: "d2", label: "2e douzaine", kind: "o", col: "6 / span 4", row: "4", name: "la deuxième douzaine" },
  { key: "d3", label: "3e douzaine", kind: "o", col: "10 / span 4", row: "4", name: "la troisième douzaine" },
  { key: "low", label: "1 à 18", kind: "o", col: "2 / span 2", row: "5", name: "manque, 1 à 18" },
  { key: "even", label: "Pair", kind: "o", col: "4 / span 2", row: "5", name: "pair" },
  { key: "red", label: "Rouge", kind: "or", col: "6 / span 2", row: "5", name: "rouge" },
  { key: "black", label: "Noir", kind: "ob", col: "8 / span 2", row: "5", name: "noir" },
  { key: "odd", label: "Impair", kind: "o", col: "10 / span 2", row: "5", name: "impair" },
  { key: "high", label: "19 à 36", kind: "o", col: "12 / span 2", row: "5", name: "passe, 19 à 36" },
];

const KEY_NAMES: Readonly<Record<string, string>> = {
  red: "Rouge",
  black: "Noir",
  odd: "Impair",
  even: "Pair",
  low: "1-18",
  high: "19-36",
  d1: "1re 12",
  d2: "2e 12",
  d3: "3e 12",
  c1: "Col. bas",
  c2: "Col. milieu",
  c3: "Col. haut",
};
export const keyName = (key: string): string => (key.startsWith("n") ? `N°${key.slice(1)}` : (KEY_NAMES[key] ?? key));
