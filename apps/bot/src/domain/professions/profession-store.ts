import type { Pools } from "@/domain/economy/pools.ts";
import type { Account } from "@/domain/economy/economy-types.ts";
import type { CastRef, CastState, MarketEntry, ProfessionPlan, ProfessionState } from "@/domain/professions/profession-types.ts";

/** Plan d'un jeu sans argent (planter, récolter, lancer la ligne) : lit l'état verrouillé du membre, décide les écritures. */
export type ActPlanner<T> = (state: ProfessionState) => ProfessionPlan<T>;

/** Plan d'une opération payante (accès, achat d'intrants, vente) : voit aussi le compte et les caisses du serveur. */
export type TradePlanner<T> = (state: ProfessionState, account: Account, pools: Pools) => ProfessionPlan<T>;

export type TradeRun<T> = Readonly<{ replayed: false; result: T }> | Readonly<{ replayed: true; result: null }>;

export type TradeOptions = Readonly<{
  /** Instant de l'opération : il fixe le jour des caisses, comme dans l'économie. */
  at: Date;
  /** Denrées dont la pression est modifiée : leurs lignes sont verrouillées pendant l'opération. */
  itemIds: readonly string[];
}>;

/**
 * Persistance des métiers. `act` et `trade` sont atomiques et sérialisés par membre : l'état est lu, `plan` décide, puis
 * les écritures du plan (et le paiement de `trade`, dans la même transaction que le compte et la réserve) s'écrivent
 * ensemble ou pas du tout. Un plan qui lève une erreur n'écrit rien.
 */
export interface ProfessionStore {
  /** Instantané en lecture seule, marché du serveur compris. */
  state(guildId: string, memberId: string): Promise<ProfessionState>;

  act<T>(guildId: string, memberId: string, at: Date, plan: ActPlanner<T>): Promise<T>;

  /** `key` est la clé d'idempotence du grand livre : une clé déjà connue rejoue sans rien réécrire (`replayed`). */
  trade<T>(guildId: string, memberId: string, key: string, options: TradeOptions, plan: TradePlanner<T>): Promise<TradeRun<T>>;

  /** Pression de vente de chaque denrée du serveur. */
  market(guildId: string): Promise<ReadonlyMap<string, MarketEntry>>;

  /** Lignes de pêche dans l'un de ces états, tous serveurs confondus (balayage et reprise après redémarrage). */
  casts(states: readonly CastState[]): Promise<readonly CastRef[]>;

  /** Efface les lignes de pêche terminées avant `before` ; renvoie leur nombre. */
  purgeFinishedCasts(before: Date): Promise<number>;

  /** `/me forget` : accès, inventaire, parcelles et ligne de pêche du membre sur ce serveur. */
  forget(guildId: string, memberId: string): Promise<void>;
}
