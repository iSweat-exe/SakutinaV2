import type { EconomyEffects } from "@/domain/economy/economy-effects.ts";
import type {
  MemberInventory,
  PurchaseRecord,
  RoleGrant,
  ShopCategory,
  ShopItem,
  ShopPlanner,
  ShopRun,
  ShopSettings,
} from "@/domain/shop/shop-types.ts";

/** Résumé des ventes d'un serveur (page Shop du panneau comme statistiques en commande). */
export type ShopSales = Readonly<{
  revenue: number;
  orders: number;
  units: number;
  top: ReadonlyArray<Readonly<{ itemId: string; name: string; units: number; revenue: number }>>;
}>;

export type RunOptions = Readonly<{
  /** Instant de l'opération : il fixe le jour des salaires et des caisses, comme dans l'économie. */
  at: Date;
  /** Articles à lire et verrouiller. */
  itemIds: readonly string[];
  /** Achat concerné (remboursement). */
  purchaseId?: string;
}>;

/** Persistance de la boutique. Chaque méthode est atomique ; `run` l'est avec le compte du membre et la réserve. */
export interface ShopStore extends EconomyEffects {
  settings(guildId: string): Promise<ShopSettings>;
  saveSettings(guildId: string, settings: ShopSettings): Promise<ShopSettings>;

  categories(guildId: string): Promise<readonly ShopCategory[]>;
  /** Catégorie de ce nom (sans tenir compte de la casse), créée si elle n'existe pas. */
  categoryNamed(guildId: string, name: string): Promise<ShopCategory>;
  deleteCategory(guildId: string, categoryId: string): Promise<boolean>;

  /** Articles du serveur ; les archivés seulement sur demande. */
  items(guildId: string, options?: Readonly<{ includeArchived?: boolean }>): Promise<readonly ShopItem[]>;
  item(guildId: string, itemId: string): Promise<ShopItem | null>;
  /** Crée ou remplace un article (stock compris). */
  saveItem(item: ShopItem): Promise<ShopItem>;

  inventory(guildId: string, memberId: string, at: Date): Promise<MemberInventory>;

  /**
   * Opération atomique de boutique : verrouille les articles, lit l'état, appelle `plan`, puis écrit d'un seul tenant
   * l'écriture économique du plan (compte, grand livre, réserve) et ses écritures de boutique. Si `plan` lève, rien
   * n'est écrit. `key` rejoue : une clé de grand livre déjà connue renvoie le résultat enregistré (`replayed`) — réservé
   * aux plans qui écrivent au grand livre.
   */
  run<T>(guildId: string, memberId: string, key: string, options: RunOptions, plan: ShopPlanner<T>): Promise<ShopRun<T>>;

  /** Ajoute (ou retire, si négatif) des exemplaires ; renvoie la quantité obtenue. Refuse de passer sous zéro. */
  adjust(guildId: string, memberId: string, itemId: string, delta: number, at: Date): Promise<number>;

  /** Déplace des exemplaires d'un membre à un autre. Refuse si l'expéditeur n'en a pas assez. */
  move(guildId: string, fromId: string, toId: string, itemId: string, quantity: number, at: Date): Promise<void>;

  /** Enregistre (ou prolonge) un rôle temporaire. */
  saveRoleGrant(grant: RoleGrant): Promise<RoleGrant>;
  roleGrantOf(guildId: string, memberId: string, roleId: string): Promise<RoleGrant | null>;
  /** Rôles temporaires arrivés à échéance, les plus anciens d'abord. */
  dueRoleGrants(at: Date, limit: number): Promise<readonly RoleGrant[]>;
  removeRoleGrant(id: string): Promise<void>;

  purchase(guildId: string, purchaseId: string): Promise<PurchaseRecord | null>;
  sales(guildId: string, since: Date): Promise<ShopSales>;

  /** `/me forget` : inventaire, achats, boosts et rôles temporaires du membre ; renvoie les rôles à retirer. */
  forget(guildId: string, memberId: string): Promise<readonly RoleGrant[]>;

  /** Efface les boosts expirés avant `before` ; renvoie leur nombre. */
  purgeExpired(before: Date): Promise<number>;
}
