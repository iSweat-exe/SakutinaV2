/** Niveau maximal d'un métier. */
export const MAX_LEVEL = 20;
/** Expérience du niveau `n` : `XP_STEP × (n − 1)²`. */
const XP_STEP = 60;

export const levelOf = (xp: number): number => Math.min(MAX_LEVEL, 1 + Math.floor(Math.sqrt(Math.max(xp, 0) / XP_STEP)));

/** Expérience totale qu'il faut pour atteindre `level` (0 au niveau 1). */
export const xpForLevel = (level: number): number => XP_STEP * (Math.max(level, 1) - 1) ** 2;

/** Une vente ne peut pas retirer plus de ce pourcentage de la réserve du serveur : un joueur ne vide pas la caisse d'un coup. */
export const PAYOUT_MAX_PERCENT = 2;

/** Plafond de quantité d'une seule opération (achat ou vente) : borne le calcul de prix et les messages. */
export const MAX_BATCH = 500;

/* ---- Marché : offre et demande par serveur ---- */

/** La pression de vente d'une denrée est divisée par deux toutes les 8 h : sans vente, le prix revient seul vers sa base. */
export const PRESSURE_HALF_LIFE_MS = 8 * 3_600_000;
/** Chaque unité vendue ajoute 1 000 millièmes de pression. */
export const PRESSURE_PER_UNIT_MILLI = 1_000;
/** Pression (en millièmes) qui sature la moitié de la denrée : 25 unités récemment vendues. */
export const PRESSURE_HALF_SATURATION_MILLI = 25_000;
/** Le prix d'une denrée reste entre ces deux pourcentages de son prix de base. */
export const PRICE_MIN_PERCENT = 50;
export const PRICE_MAX_PERCENT = 150;
/** Effet d'une denrée saturée sur son propre prix, et de ses voisines saturées sur le sien (demande reportée). */
export const OWN_SATURATION_WEIGHT = 60;
export const NEIGHBOUR_SATURATION_WEIGHT = 60;
