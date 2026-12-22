import type { AdventureErrorCode, AdventureFailure } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import { formatWait } from "./times.ts";

const MESSAGES: Readonly<Record<AdventureErrorCode, string>> = {
  bad_request: "Demande invalide.",
  unauthorized: "Session expirée : relance l'Activity.",
  rate_limited: "Doucement : réessaie dans un instant.",
  unavailable: "Le serveur ne répond pas pour l'instant.",
  internal: "Une erreur est survenue.",
  invalid_amount: "Montant invalide.",
  insufficient_funds: "Tu n'as pas assez de pièces.",
  cooldown: "Pas encore disponible.",
  balance_limit: "Ton solde atteindrait la limite autorisée.",
  self_transfer: "Tu ne peux pas te l'envoyer à toi-même.",
  bet_limits: "Mise hors des limites du serveur.",
  game_closed: "Ce jeu est fermé sur ce serveur.",
  salary_exhausted: "Le budget des salaires du jour est épuisé : reviens demain.",
  reserve_short: "La réserve du serveur ne peut pas payer autant d'un coup.",
  casino_limit: "Le casino ne peut pas couvrir cet échange pour l'instant.",
  shares_unavailable: "Pas assez d'actions disponibles.",
  market_closed: "La bourse est fermée : le cours n'est pas disponible.",
  holding_limit: "Tu détiens déjà le maximum d'actions.",
  unknown_profession: "Ce métier n'existe pas.",
  unknown_item: "Cette ressource n'existe pas.",
  not_unlocked: "Débloque d'abord ce métier.",
  already_unlocked: "Ce métier est déjà débloqué.",
  level_required: "Ton niveau de métier est trop bas.",
  not_enough_items: "Tu n'en as pas assez.",
  invalid_quantity: "Quantité invalide.",
  payout_limit: "La réserve du serveur ne peut pas payer autant d'un coup.",
  no_free_plot: "Aucune parcelle libre.",
  no_seeds: "Tu n'as pas de graines pour cette culture.",
  nothing_ready: "Rien n'est prêt à récolter.",
  no_bait: "Plus d'appât : achètes-en.",
  cast_active: "Une ligne est déjà à l'eau.",
  unknown_crop: "Cette culture n'existe pas.",
  cast_elsewhere: "Une pêche est en cours sur Discord : termine-la là-bas.",
  shop_closed: "La boutique est fermée sur ce serveur.",
  item_not_found: "Cet article n'existe pas.",
  item_unavailable: "Cet article n'est plus en vente.",
  sold_out: "Cet article est épuisé.",
  limit_reached: "Tu as atteint la limite d'achats de cet article.",
  requirement_unmet: "Tu ne remplis pas les conditions de cet article.",
  not_owned: "Tu ne possèdes pas cet objet.",
  not_sellable: "Cet objet ne se revend pas.",
  not_transferable: "Cet objet ne se transmet pas.",
  self_gift: "Tu ne peux pas te l'offrir.",
  not_usable: "Cet objet ne s'utilise pas.",
  nothing_to_reset: "Rien à réinitialiser pour l'instant.",
  role_unavailable: "Le rôle de cet article n'est pas disponible.",
  role_failed: "Le rôle n'a pas pu être donné : l'achat est annulé.",
  role_owned: "Vous avez déjà ce rôle pour de bon : l'achat est annulé.",
  invalid_item: "Article invalide.",
};

/** A refusal as French text, with the figure the server gave when it helps (wait, level, limit). */
export function describeFailure(failure: AdventureFailure): string {
  const { details } = failure;

  switch (failure.error) {
    case "cooldown":
      return details?.remainingMs ? `Pas encore : reviens dans ${formatWait(details.remainingMs)}.` : MESSAGES.cooldown;
    case "rate_limited":
      return details?.remainingMs ? `Doucement : réessaie dans ${formatWait(details.remainingMs)}.` : MESSAGES.rate_limited;
    case "level_required":
      return details?.level ? `Il faut le niveau ${details.level} de ce métier.` : MESSAGES.level_required;
    case "insufficient_funds":
      return details?.available !== undefined ? `Il te manque des pièces (tu as ${fmt(details.available)}).` : MESSAGES.insufficient_funds;
    case "not_enough_items":
      return details?.available !== undefined ? `Tu n'en as que ${fmt(details.available)}.` : MESSAGES.not_enough_items;
    case "holding_limit":
      return details?.max !== undefined ? `Tu ne peux en acheter que ${fmt(details.max)} de plus.` : MESSAGES.holding_limit;
    case "shares_unavailable":
      return details?.shares !== undefined ? `Seulement ${fmt(details.shares)} action(s) possible(s).` : MESSAGES.shares_unavailable;
    default:
      return MESSAGES[failure.error];
  }
}
