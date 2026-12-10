import type { ErrorCode, Outcome, SeatStatus } from "@sakutina/activity-protocol";

/** Textes de l'interface (français, comme le bot). */
export const text = {
  connecting: "Connexion à Discord…",
  reconnecting: "Connexion perdue, reconnexion…",
  title: "Blackjack",
  dealer: "Croupier",
  sit: "S'asseoir",
  leave: "Se lever",
  hit: "Tirer",
  stand: "Rester",
  double: "Doubler",
  bet: "Miser",
  betAmount: "Mise",
  wallet: "Portefeuille",
  spectating: "Une manche est en cours : tu pourras t'asseoir à la prochaine.",
  waitingBets: "En attente des mises…",
  yourTurn: "À toi de jouer",
  turnOf: (name: string) => `Tour de ${name}`,
  empty: "Table vide. Assieds-toi pour lancer une partie.",
  total: (n: number) => `${n}`,
} as const;

export const errors: Record<ErrorCode, string> = {
  full: "La table est pleine.",
  seated: "Tu es déjà assis.",
  not_seated: "Assieds-toi d'abord.",
  wrong_phase: "Impossible à ce moment de la manche.",
  not_your_turn: "Ce n'est pas ton tour.",
  cannot_double: "Tu ne peux doubler qu'avec tes deux premières cartes.",
  bad_bet: "Mise invalide.",
  no_bets: "Personne n'a misé.",
  insufficient_funds: "Tu n'as pas assez de pièces.",
  bet_limits: "Mise hors des limites du serveur.",
  game_closed: "Le blackjack est fermé sur ce serveur.",
  casino_limit: "Le casino ne peut pas couvrir cette mise pour l'instant.",
  unauthorized: "Session expirée : relance l'Activity.",
  internal: "Une erreur est survenue.",
};

export const statuses: Record<SeatStatus, string> = {
  betting: "Mise en cours",
  ready: "A misé",
  playing: "Joue",
  stood: "Reste",
  bust: "Dépasse 21",
  blackjack: "Blackjack",
};

export const outcomes: Record<Outcome, string> = { blackjack: "Blackjack", win: "Gagné", push: "Égalité", lose: "Perdu" };
