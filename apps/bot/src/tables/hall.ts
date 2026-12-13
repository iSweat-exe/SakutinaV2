import type { GameId } from "@sakutina/activity-protocol";

/** How long the lobby counts down once a game has its majority (includes the "on y va" banner on the client). */
export const LAUNCH_MS = 6_500;

export type HallPhase = "voting" | "launching" | "open";

/**
 * The vote of one voice channel, as pure state: who voted for which game, and whether the majority has started
 * the countdown. Time and timers stay in the room.
 */
export class Hall {
  phase: HallPhase = "voting";
  game: GameId | null = null;
  launchAt: number | null = null;
  private readonly votes = new Map<string, GameId>();

  voteOf(memberId: string): GameId | null {
    return this.votes.get(memberId) ?? null;
  }

  /** A strict majority of the connected members; a lone player decides alone. */
  need(connected: number): number {
    return Math.floor(connected / 2) + 1;
  }

  /** Games that cannot start with fewer players than this (the others can be played alone). */
  static minPlayers(game: GameId): number {
    return game === "snake" || game === "poker" ? 2 : 1;
  }

  vote(memberId: string, game: GameId): void {
    if (this.phase !== "voting") return;

    this.votes.set(memberId, game);
  }

  unvote(memberId: string): void {
    this.votes.delete(memberId);
  }

  get voteCount(): number {
    return this.votes.size;
  }

  forget(memberId: string): void {
    this.votes.delete(memberId);
  }

  /** The game that reached the majority, if any. */
  winner(connected: number): GameId | null {
    const need = this.need(connected);
    const counts = new Map<GameId, number>();

    for (const game of this.votes.values()) {
      counts.set(game, (counts.get(game) ?? 0) + 1);
    }

    for (const [game, count] of counts) {
      if (count >= need) return game;
    }

    return null;
  }

  launch(game: GameId, at: number): void {
    this.phase = "launching";
    this.game = game;
    this.launchAt = at;
  }

  open(): void {
    this.phase = "open";
    this.launchAt = null;
  }

  /** Back to the vote, with a clean slate. */
  reset(): void {
    this.phase = "voting";
    this.game = null;
    this.launchAt = null;
    this.votes.clear();
  }
}
