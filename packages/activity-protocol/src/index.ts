/**
 * Contrat entre l'interface de l'Activity (apps/activity) et son serveur (apps/bot/src/activity). Types seulement :
 * aucune dépendance, aucun code exécutable, pour que les deux côtés restent indépendants l'un de l'autre.
 */

export type Rank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";
export type Suit = "♠" | "♥" | "♦" | "♣";

/** Une carte vue par un joueur ; `null` = face cachée (la seconde carte du croupier tant que la manche court). */
export type CardView = Readonly<{ rank: Rank; suit: Suit }> | null;

export type SeatStatus = "betting" | "ready" | "playing" | "stood" | "bust" | "blackjack";
export type Phase = "betting" | "playing" | "finished";
export type Outcome = "blackjack" | "win" | "push" | "lose";

export type SeatView = Readonly<{
  memberId: string;
  /** Nom affiché sur le serveur (pseudo, sinon nom Discord). */
  name: string;
  bet: number;
  hand: readonly CardView[];
  /** Total de la main ; `null` quand elle n'a pas encore de cartes. */
  total: number | null;
  status: SeatStatus;
  /** Issue, seulement une fois la manche finie. */
  outcome: Outcome | null;
  /** Gain net, seulement une fois la manche finie. */
  net: number | null;
}>;

/** L'état d'une table tel que le voit un joueur : jamais le jeu restant, jamais la carte cachée. */
export type TableView = Readonly<{
  phase: Phase;
  seats: readonly SeatView[];
  dealer: readonly CardView[];
  dealerTotal: number | null;
  /** Membre dont c'est le tour ; `null` hors de la phase de jeu. */
  turn: string | null;
  /** Identifiant du joueur qui reçoit cette vue. */
  you: string;
  /** Portefeuille du joueur qui reçoit cette vue ; `null` tant qu'il n'est pas connu. */
  balance: number | null;
  /** Limites de mise du blackjack sur ce serveur. */
  limits: Readonly<{ min: number; max: number }>;
}>;

export type ClientMessage =
  | Readonly<{ type: "sit" }>
  | Readonly<{ type: "leave" }>
  | Readonly<{ type: "bet"; amount: number }>
  | Readonly<{ type: "hit" }>
  | Readonly<{ type: "stand" }>
  | Readonly<{ type: "double" }>;

export type ErrorCode =
  | "full"
  | "seated"
  | "not_seated"
  | "wrong_phase"
  | "not_your_turn"
  | "cannot_double"
  | "bad_bet"
  | "no_bets"
  | "insufficient_funds"
  | "bet_limits"
  | "game_closed"
  | "casino_limit"
  | "unauthorized"
  | "internal";

export type ServerMessage =
  | Readonly<{ type: "table"; table: TableView }>
  | Readonly<{ type: "error"; code: ErrorCode }>;
