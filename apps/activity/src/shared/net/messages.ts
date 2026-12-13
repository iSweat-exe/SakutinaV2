import type { ErrorCode } from "@sakutina/activity-protocol";

/** Interface texts: French, like the bot. */
export const text = {
  connecting: "Connexion à Discord…",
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
  game_closed: "Ce jeu est fermé sur ce serveur.",
  no_slip: "Place au moins un jeton.",
  table_full: "Table pleine : baisse ta mise.",
  casino_limit: "Le casino ne peut pas couvrir cette mise pour l'instant.",
  spectating: "Tu regardes la partie : rejoins-la pour jouer.",
  need_players: "Il faut au moins deux joueurs dans l'arène.",
  unknown_item: "Cet article n'existe pas.",
  already_owned: "Tu possèdes déjà cet article.",
  not_for_sale: "Cet article n'est pas à vendre.",
  no_game: "Personne ne joue à cet endroit pour l'instant.",
  unauthorized: "Session expirée : relance l'Activity.",
  internal: "Une erreur est survenue.",
};
