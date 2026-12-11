/** Shape returned by `panel_casino` and `panel_set_casino_game`, and its validation (no I/O). */
export const GAMES = ["slots", "blackjack", "roulette", "coinflip", "dice", "wheel", "plinko"] as const;
export type GameName = (typeof GAMES)[number];

/** One casino game as the bot applies it on this server. */
export type CasinoGame = Readonly<{
  game: GameName;
  /** Closed games refuse every bet; hands already in progress finish. */
  enabled: boolean;
  /** The game's fixed cap (not a setting: it is set in the bot's code). */
  maxBet: number;
  /**
   * Largest bet the casino account can cover right now (1% of it, and the worst win under 20% of it); the bot applies
   * the smaller of this and `maxBet`. `null` from a database without a casino account.
   */
  coveredBet: number | null;
  /** Rounds played in the last 24 h. */
  rounds24h: number;
  /** What the casino account gained (positive) or paid out (negative) on this game in the last 24 h. */
  houseNet24h: number;
}>;

export type Casino = Readonly<{
  generatedAt: string;
  currencyName: string;
  /** Smallest bet, the same for every game. */
  minBet: number;
  /** Always the four games, in display order. */
  games: readonly CasinoGame[];
}>;

/** The bet a player can actually place on this game right now: the fixed cap, or what the casino account covers if that is lower. */
export const effectiveMaxBet = (game: CasinoGame): number => (game.coveredBet === null ? game.maxBet : Math.min(game.maxBet, game.coveredBet));

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isInteger = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);

function parseGame(value: unknown): CasinoGame | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (
    !GAMES.includes(v.game as GameName) ||
    typeof v.enabled !== "boolean" ||
    !isCount(v.max_bet) ||
    !isCount(v.rounds_24h) ||
    !isInteger(v.house_net_24h)
  ) {
    return null;
  }

  return {
    game: v.game as GameName,
    enabled: v.enabled,
    maxBet: v.max_bet,
    coveredBet: isCount(v.covered_bet) ? v.covered_bet : null,
    rounds24h: v.rounds_24h,
    houseNet24h: v.house_net_24h,
  };
}

/** Validates the JSON of the casino functions; `null` for anything that does not have the expected shape. */
export function parseCasino(value: unknown): Casino | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (
    typeof v.generated_at !== "string" ||
    typeof v.currency_name !== "string" ||
    !v.currency_name.trim() ||
    !isCount(v.min_bet) ||
    !Array.isArray(v.games) ||
    v.games.length !== GAMES.length
  ) {
    return null;
  }

  const games: CasinoGame[] = [];

  for (const item of v.games as unknown[]) {
    const game = parseGame(item);

    // Each game exactly once, in the order of GAMES: the view relies on it.
    if (!game || game.game !== GAMES[games.length]) {
      return null;
    }

    games.push(game);
  }

  return {
    generatedAt: v.generated_at,
    currencyName: v.currency_name,
    minBet: v.min_bet,
    games,
  };
}
