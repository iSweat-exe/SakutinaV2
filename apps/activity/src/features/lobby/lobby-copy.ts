import type { GameId } from "@sakutina/activity-protocol";

const count = (n: number, word: string): string => `${n} ${word}${n > 1 ? "s" : ""}`;

type Copy = Readonly<{
  title: string;
  join: string;
  tip: string;
  /** What the lobby says about the room, from the number of members, the seats and the people on the bench. */
  room: (members: number, seats: number, bench: number) => string;
}>;

/** Everything the lobby words differently for each game. */
export const LOBBY_COPY: Readonly<Record<GameId, Copy>> = {
  blackjack: {
    title: "BLACKJACK",
    join: "REJOINDRE LA TABLE",
    tip: "Astuce : doublez sur 10 ou 11 quand le croupier montre un petit chiffre.",
    room: (_members, seats, bench) => `${count(seats, "place")} à la table${bench > 0 ? `, ${bench} en tribune` : ""}`,
  },
  roulette: {
    title: "ROULETTE",
    join: "REJOINDRE LA ROULETTE",
    tip: "Astuce : rouge ou noir paie 1 pour 1, un numéro plein paie 35 pour 1.",
    room: (members) => `${count(members, "joueur")} à la roue`,
  },
  slots: {
    title: "MACHINE À SOUS",
    join: "REJOINDRE LA MACHINE",
    tip: "Astuce : trois 7 paient 120 fois la mise et remportent la cagnotte.",
    room: (members) => `${count(members, "joueur")} à la machine`,
  },
  poker: {
    title: "POKER",
    join: "REJOINDRE LA TABLE",
    tip: "Astuce : pas de rake tant que le flop n'est pas distribué.",
    room: (members) => `${count(members, "joueur")} autour de la table (2 à 6)`,
  },
  dice: {
    title: "DÉS",
    join: "REJOINDRE LA TABLE",
    tip: "Astuce : le lancer est commun, chacun joue contre le casino.",
    room: (members) => `${count(members, "joueur")} à la table`,
  },
  snake: {
    title: "SNAKE BATTLE",
    join: "REJOINDRE L'ARÈNE",
    tip: "Astuce : les bords sont ouverts, on ressort de l'autre côté. Espace utilise ton bonus.",
    room: (members) => `${count(members, "joueur")} dans l'arène (2 à 8)`,
  },
};

export const copyOf = (game: GameId | null): Copy => LOBBY_COPY[game ?? "blackjack"];
