import type { Account } from "@/domain/economy/economy-types.ts";
import type { AccountOnlyMutation, Mutation } from "@/domain/economy/economy-store.ts";
import type { Pools } from "@/domain/economy/pools.ts";

/** Types de la boutique. Aucune dépendance à Discord ni à la base. */

export const ITEM_KINDS = ["role", "boost", "object", "consumable"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Les gains qu'un boost d'argent multiplie. */
export const BOOST_TARGETS = ["work", "daily", "interest"] as const;
export type BoostTarget = (typeof BOOST_TARGETS)[number];

/** Ce qu'un article fait quand il est appliqué (à l'achat pour un rôle ou un boost, à l'usage pour un consommable). */
export type ItemEffect =
  | Readonly<{ type: "none" }>
  /** Donne un rôle Discord ; `durationSeconds` à `null` = permanent. */
  | Readonly<{ type: "role"; roleId: string; durationSeconds: number | null }>
  /** Multiplie des gains pendant `durationSeconds` : `percent` 150 = ×1,5. */
  | Readonly<{ type: "boost"; targets: readonly BoostTarget[]; percent: number; durationSeconds: number }>
  /** Coffre : une somme tirée entre `min` et `max`, payée par la réserve. */
  | Readonly<{ type: "money"; min: number; max: number }>
  /** Permet de refaire `/economy work` tout de suite. */
  | Readonly<{ type: "work_reset" }>
  /** Exempte de l'impôt du dimanche pendant `durationSeconds`. */
  | Readonly<{ type: "tax_shield"; durationSeconds: number }>;

export type EffectType = ItemEffect["type"];

export type ShopItem = Readonly<{
  id: string;
  guildId: string;
  categoryId: string | null;
  name: string;
  description: string;
  /** Texte court affiché devant le nom (un emoji, par exemple). */
  icon: string | null;
  imageUrl: string | null;
  kind: ItemKind;
  price: number;
  effect: ItemEffect;
  /** Exemplaires restants pour tout le serveur ; `null` = illimité. */
  stock: number | null;
  /** Achats cumulés permis par membre ; `null` = illimité. */
  maxPerMember: number | null;
  availableFrom: Date | null;
  availableUntil: Date | null;
  requiredRoleId: string | null;
  /** Ancienneté minimale sur le serveur, en jours. */
  requiredDays: number | null;
  /** Objet que le membre doit posséder (il n'est pas consommé). */
  requiredItemId: string | null;
  transferable: boolean;
  sellable: boolean;
  active: boolean;
  archivedAt: Date | null;
  position: number;
  createdAt: Date;
}>;

export type ShopCategory = Readonly<{ id: string; guildId: string; name: string; position: number }>;

export type ShopSettings = Readonly<{
  enabled: boolean;
  /** Part du prix rendue à la revente d'un objet vendable, en pourcentage. */
  resalePercent: number;
  /** Multiplicateur maximal d'un boost, en pourcentage (200 = ×2). */
  boostMaxPercent: number;
}>;

export const DEFAULT_SHOP_SETTINGS: ShopSettings = { enabled: true, resalePercent: 50, boostMaxPercent: 200 };

export const EFFECT_KINDS = ["boost_work", "boost_daily", "boost_interest", "tax_shield"] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];

export type MemberEffect = Readonly<{
  guildId: string;
  memberId: string;
  kind: EffectKind;
  /** 100 = aucun bonus. */
  percent: number;
  expiresAt: Date;
}>;

export type TemporaryRole = Readonly<{ roleId: string; expiresAt: Date }>;

export type InventoryStack = Readonly<{ item: ShopItem; quantity: number }>;

/** What the shop itself keeps for a member. */
export type StoredInventory = Omit<MemberInventory, "roleGrants">;

export type MemberInventory = Readonly<{
  stacks: readonly InventoryStack[];
  effects: readonly MemberEffect[];
  roleGrants: readonly TemporaryRole[];
}>;

export type PurchaseRecord = Readonly<{
  id: string;
  guildId: string;
  memberId: string;
  itemId: string;
  itemName: string;
  kind: ItemKind;
  quantity: number;
  unitPrice: number;
  total: number;
  idempotencyKey: string;
  createdAt: Date;
  refundedAt: Date | null;
}>;

/** Ce que le membre est sur Discord : rôles et date d'arrivée (pour les prérequis d'un article). */
export type MemberContext = Readonly<{ roleIds: readonly string[]; joinedAt: Date | null }>;

/** État lu (et verrouillé) par la base avant de décider d'une opération. */
export type ShopState = Readonly<{
  settings: ShopSettings;
  /** Les articles demandés, avec leur stock actuel. */
  items: ReadonlyMap<string, ShopItem>;
  /** Tout l'inventaire du membre : article → quantité. */
  inventory: ReadonlyMap<string, number>;
  /** Quantités déjà achetées (et non remboursées) par le membre, pour les articles demandés. */
  purchased: ReadonlyMap<string, number>;
  /** Boosts et protections actifs du membre. */
  effects: readonly MemberEffect[];
  /** L'achat à rembourser, pour un remboursement. */
  purchase: PurchaseRecord | null;
}>;

/** Ce qu'une opération écrit côté boutique, dans la même transaction que le compte du membre. */
export type ShopWrites = Readonly<{
  /** Variation de stock (négatif à l'achat) ; ignorée pour un stock illimité. */
  stock?: ReadonlyArray<Readonly<{ itemId: string; delta: number }>>;
  /** Variation de l'inventaire du membre. */
  inventory?: ReadonlyArray<Readonly<{ itemId: string; delta: number }>>;
  purchase?: PurchaseRecord;
  /** Achat remboursé : il reçoit sa date de remboursement. */
  refundedPurchaseId?: string;
  /** Boosts et protections après l'opération (insérés ou remplacés). */
  effects?: readonly MemberEffect[];
}>;

export type ShopPlan<T> = Readonly<{
  result: T;
  /** Écriture économique de l'opération : débit, crédit de la réserve, ou seulement le compte. `undefined` = aucune. */
  mutation?: Mutation | AccountOnlyMutation;
  writes: ShopWrites;
}>;

export type ShopPlanner<T> = (state: ShopState, account: Account, pools: Pools) => ShopPlan<T>;

/** Résultat d'une opération : rejouée (clé déjà connue), elle n'a rien réécrit et le résultat d'origine n'est pas rendu. */
export type ShopRun<T> = Readonly<{ replayed: false; result: T }> | Readonly<{ replayed: true; result: null }>;
