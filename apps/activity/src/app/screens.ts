import type { GameId } from "@sakutina/activity-protocol";

export type GameScreen = "table" | "roulette" | "slots" | "snake";
export type Screen = "home" | "lobby" | "results" | "profile" | "settings" | GameScreen;

/** The screen that plays a game (blackjack is the « table »). */
export const screenOf = (game: GameId | null): GameScreen => (game === "roulette" ? "roulette" : game === "slots" ? "slots" : game === "snake" ? "snake" : "table");
