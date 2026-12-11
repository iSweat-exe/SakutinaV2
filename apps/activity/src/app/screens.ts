import type { GameId } from "@sakutina/activity-protocol";

export type GameScreen = "table" | "roulette" | "slots" | "snake" | "poker" | "dice";
export type Screen = "home" | "lobby" | "results" | "profile" | "settings" | GameScreen;

/** The screen that plays a game (blackjack is the « table »). */
const SCREENS: Readonly<Partial<Record<GameId, GameScreen>>> = {
  roulette: "roulette",
  slots: "slots",
  snake: "snake",
  poker: "poker",
  dice: "dice",
};

export const screenOf = (game: GameId | null): GameScreen => (game ? SCREENS[game] : undefined) ?? "table";
