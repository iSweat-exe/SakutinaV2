import type { Mutation } from "@/domain/economy/economy-store.ts";

export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export const RARITIES: readonly Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];

/**
 * Une ressource d'un métier. Un intrant (graine, appât) s'achète à prix fixe ; un produit (récolte, poisson) s'obtient en
 * jouant et se revend au prix du marché du serveur, borné autour de `basePrice`.
 */
export type ProfessionItem = Readonly<{
  id: string;
  professionId: string;
  kind: "input" | "product";
  /** Prix fixe d'un intrant, prix de référence d'un produit. */
  basePrice: number;
  rarity: Rarity;
  /** Niveau du métier exigé pour acheter cet intrant. */
  minLevel: number;
}>;

/**
 * Définition déclarative d'un métier. Ajouter un métier = un fichier de définition (`domain/professions/<id>.ts`)
 * déclaré dans `catalog.ts`, plus un gestionnaire de jeu dans `discord/professions/` : l'accès, l'inventaire, la vente,
 * les prix et les commandes `/job` sont communs. Les textes français sont dans `discord/messages/professions.ts`.
 */
export type ProfessionDefinition = Readonly<{
  id: string;
  /** Prix d'accès, payé une fois par membre à la réserve du serveur. */
  unlockPrice: number;
  items: readonly ProfessionItem[];
}>;

/** Pression de vente d'une denrée, à l'instant `updatedAt` (elle décroît seule ensuite). */
export type MarketEntry = Readonly<{ pressureMilli: number; updatedAt: Date }>;

export type PlotRow = Readonly<{ slot: number; cropId: string; plantedAt: Date; readyAt: Date }>;

export type CastState = "waiting" | "biting" | "caught" | "escaped" | "abandoned";

export type CastRow = Readonly<{
  state: CastState;
  channelId: string | null;
  messageId: string | null;
  startedAt: Date;
  biteAt: Date;
  expiresAt: Date | null;
  finishedAt: Date | null;
}>;

export type CastRef = Readonly<{ guildId: string; memberId: string; cast: CastRow }>;

/** Tout ce qu'un membre possède dans les métiers d'un serveur : lu et verrouillé dans la transaction qui le modifie. */
export type ProfessionState = Readonly<{
  /** Identifiant du métier → expérience. Un métier absent n'est pas débloqué. */
  memberships: ReadonlyMap<string, number>;
  inventory: ReadonlyMap<string, number>;
  plots: readonly PlotRow[];
  cast: CastRow | null;
  /** Pression de vente de toutes les denrées du serveur (absente = 0). */
  market: ReadonlyMap<string, MarketEntry>;
}>;

export type PlotWrite = Readonly<{ slot: number; plant: Readonly<{ cropId: string; plantedAt: Date; readyAt: Date }> | null }>;

/** Écritures d'un jeu de métier, appliquées dans la même transaction que le paiement éventuel. */
export type ProfessionWrites = Readonly<{
  unlock?: readonly string[];
  xp?: ReadonlyArray<Readonly<{ professionId: string; delta: number }>>;
  inventory?: ReadonlyArray<Readonly<{ itemId: string; delta: number }>>;
  plots?: readonly PlotWrite[];
  /** Remplace la ligne de pêche du membre. */
  cast?: CastRow;
  /** Nouvelle pression d'une denrée (valeur absolue, déjà décroissante). */
  market?: ReadonlyArray<Readonly<{ itemId: string; pressureMilli: number }>>;
}>;

export type ProfessionPlan<T> = Readonly<{ writes: ProfessionWrites; result: T; mutation?: Mutation }>;

export const emptyState = (): ProfessionState => ({
  memberships: new Map(),
  inventory: new Map(),
  plots: [],
  cast: null,
  market: new Map(),
});
