/** Source d'aléa : un réel dans [0, 1). En production, `secureRandom` ; dans les tests, une suite choisie. */
export type Random = () => number;

/** Aléa non prévisible (`crypto`), jamais `Math.random` : de l'argent virtuel dépend du tirage. */
export const secureRandom: Random = () => {
  const [value] = crypto.getRandomValues(new Uint32Array(1));

  return (value ?? 0) / 2 ** 32;
};

/** Entier uniforme dans [0, bound). */
export function randomInt(random: Random, bound: number): number {
  return Math.min(bound - 1, Math.floor(random() * bound));
}

export const GAMES = ["slots", "blackjack", "roulette", "coinflip", "dice", "wheel", "plinko"] as const;
export type Game = (typeof GAMES)[number];

/** Mise minimale commune à tous les jeux. */
export const MIN_BET = 10;

/** Mise maximale par défaut de chaque jeu : le jeu le moins favorable au joueur (machine à sous) est aussi le plus bridé. */
export const MAX_BET: Readonly<Record<Game, number>> = {
  slots: 500,
  blackjack: 2_000,
  roulette: 1_000,
  coinflip: 250,
  dice: 500,
  wheel: 500,
  plinko: 250,
};

/**
 * Pire gain net d'une partie, en multiple de la mise : c'est ce que le compte du casino doit pouvoir couvrir.
 * Machine à sous : trois 7 paient 120 fois la mise (le jackpot vient de sa cagnotte, pas du casino) ; blackjack :
 * une main doublée gagnée rapporte deux mises ; roulette : un numéro plein paie 35 fois ; pile ou face : une fois ;
 * dés : à 10 % de chance, 9,7 fois la mise (9 de gain net, arrondi au-dessus) ; roue : la case à 5 fois (4 de gain net) ;
 * plinko : la case extrême du risque élevé, 20 fois (19 de gain net). Chaque jeu doit prouver que son pire gain tient ici.
 */
export const WORST_NET: Readonly<Record<Game, number>> = { slots: 119, blackjack: 2, roulette: 35, coinflip: 1, dice: 9, wheel: 4, plinko: 19 };

/** Plafond absolu qu'un serveur peut choisir pour la mise maximale d'un jeu (le panneau et la base le vérifient aussi). */
export const BET_CEILING = 100_000;

/** Réglages d'un jeu pour un serveur : ouvert ou fermé, et mise maximale (au moins `MIN_BET`, au plus `BET_CEILING`). */
export type GameSettings = Readonly<{ enabled: boolean; maxBet: number }>;
export type CasinoSettings = Readonly<Record<Game, GameSettings>>;

/** Tout ouvert, plafonds historiques : ce que voit un serveur qui n'a rien réglé. */
export function defaultCasinoSettings(): CasinoSettings {
  return {
    slots: { enabled: true, maxBet: MAX_BET.slots },
    blackjack: { enabled: true, maxBet: MAX_BET.blackjack },
    roulette: { enabled: true, maxBet: MAX_BET.roulette },
    coinflip: { enabled: true, maxBet: MAX_BET.coinflip },
    dice: { enabled: true, maxBet: MAX_BET.dice },
    wheel: { enabled: true, maxBet: MAX_BET.wheel },
    plinko: { enabled: true, maxBet: MAX_BET.plinko },
  };
}

/** Casino coupé (interrupteur général) : tous les jeux fermés, plafonds inchangés pour la réouverture. */
export function closeAllGames(settings: CasinoSettings): CasinoSettings {
  return Object.fromEntries(
    Object.entries(settings).map(([game, rules]) => [game, { ...rules, enabled: false }]),
  ) as unknown as CasinoSettings;
}

/** Un jeu fini : combien le joueur récupère (mise comprise) pour une mise donnée. */
export type Settlement = Readonly<{ bet: number; payout: number }>;

/** Gain net : positif si le joueur a gagné, négatif s'il a perdu, nul à égalité. */
export const netOf = ({ bet, payout }: Settlement): number => payout - bet;
