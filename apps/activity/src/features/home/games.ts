import type { GameId } from "@sakutina/activity-protocol";

export type GameCard = Readonly<{
  id: GameId | null;
  title: string;
  sub: string;
  bg: string;
  rot: number;
  mt: number;
  art: "bj" | "roul" | "slot" | "poker" | "dice" | "snake";
  /** Players needed to start a game (1 when it can be played alone). */
  minPlayers: number;
  fresh?: boolean;
  hint?: string;
}>;

export const GAMES: readonly GameCard[] = [
  { id: "blackjack", minPlayers: 1, title: "Blackjack", sub: "Battez le croupier à 21", bg: "#14b88a", rot: -3, mt: 12, art: "bj" },
  { id: "roulette", minPlayers: 1, title: "Roulette", sub: "Rouge, noir ou numéro plein", bg: "#ff4f8b", rot: 0, mt: 0, art: "roul" },
  { id: "slots", minPlayers: 1, title: "Machine à sous", sub: "Trois 7 et c'est le jackpot", bg: "#8b4dff", rot: 3, mt: 12, art: "slot" },
  {
    id: "snake",
    minPlayers: 2,
    title: "Snake Battle",
    sub: "Le dernier serpent en vie gagne",
    bg: "#ffcf3f",
    rot: -3,
    mt: 12,
    art: "snake",
    fresh: true,
    hint: "2 à 8 joueurs",
  },
  {
    id: "poker",
    minPlayers: 2,
    title: "Poker",
    sub: "Texas Hold'em entre amis",
    bg: "#3fd8ff",
    rot: -3,
    mt: 12,
    art: "poker",
    fresh: true,
    hint: "2 à 6 joueurs",
  },
  {
    id: "dice",
    minPlayers: 1,
    title: "Dés",
    sub: "Pariez sur le prochain lancer",
    bg: "#ffb36b",
    rot: 0,
    mt: 0,
    art: "dice",
    fresh: true,
    hint: "Contre le casino",
  },
];

export const PER_PAGE = 3;
