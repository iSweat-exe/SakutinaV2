import { DraftStore } from "@/discord/drafts.ts";
import { parseDuration } from "@/domain/shop/shop-catalog.ts";
import type { BoostTarget, ItemEffect, ItemKind, ShopItem } from "@/domain/shop/shop-types.ts";

/** Effet d'un consommable, choisi dans le menu de l'éditeur. */
export const CONSUMABLE_EFFECTS = ["money", "work_reset", "tax_shield", "role", "boost"] as const;
export type ConsumableEffect = (typeof CONSUMABLE_EFFECTS)[number];

/** Ce que l'administrateur a saisi jusqu'ici dans l'éditeur d'article : en mémoire, jamais en base. */
export type ItemDraft = {
  /** Article modifié ; `null` pour une création. */
  itemId: string | null;
  kind: ItemKind;
  name: string;
  description: string;
  icon: string;
  imageUrl: string;
  category: string;
  price: number | null;
  consumable: ConsumableEffect | null;
  roleId: string | null;
  /** « 7d », « 12h »… ; vide = permanent pour un rôle. */
  duration: string;
  boostTarget: "all" | BoostTarget;
  boostPercent: number | null;
  moneyMin: number | null;
  moneyMax: number | null;
  stock: number | null;
  maxPerMember: number | null;
  transferable: boolean;
  sellable: boolean;
  active: boolean;
  /** En modification, l'effet de l'article est gardé tel quel (il se règle depuis le panneau). */
  keptEffect: ItemEffect | null;
};

export const emptyDraft = (): ItemDraft => ({
  itemId: null,
  kind: "object",
  name: "",
  description: "",
  icon: "",
  imageUrl: "",
  category: "",
  price: null,
  consumable: null,
  roleId: null,
  duration: "",
  boostTarget: "all",
  boostPercent: null,
  moneyMin: null,
  moneyMax: null,
  stock: null,
  maxPerMember: null,
  transferable: false,
  sellable: false,
  active: true,
  keptEffect: null,
});

/** L'éditeur d'un article existant : champs remplis, effet gardé. `categoryName` est le nom de sa catégorie. */
export function draftFromItem(item: ShopItem, categoryName: string): ItemDraft {
  return {
    ...emptyDraft(),
    itemId: item.id,
    kind: item.kind,
    name: item.name,
    description: item.description,
    icon: item.icon ?? "",
    imageUrl: item.imageUrl ?? "",
    category: categoryName,
    price: item.price,
    stock: item.stock,
    maxPerMember: item.maxPerMember,
    transferable: item.transferable,
    sellable: item.sellable,
    active: item.active,
    keptEffect: item.effect,
  };
}

/** Le type d'effet qui compte : celui d'un consommable est choisi, les autres types sont leur propre effet. */
export const effectKindOf = (draft: ItemDraft): string | null => (draft.kind === "consumable" ? draft.consumable : draft.kind);

export type EffectRead = Readonly<{ effect: ItemEffect }> | Readonly<{ problem: "missing" | "duration"; field?: string }>;

/** L'effet qu'expriment les choix de l'éditeur ; sinon ce qui manque. */
export function effectOf(draft: ItemDraft): EffectRead {
  if (draft.keptEffect) {
    return { effect: draft.keptEffect };
  }

  const duration = draft.duration.trim() === "" ? null : parseDuration(draft.duration);

  if (draft.duration.trim() !== "" && duration === null) {
    return { problem: "duration" };
  }

  switch (effectKindOf(draft)) {
    case "object":
      return { effect: { type: "none" } };
    case "role":
      return draft.roleId
        ? { effect: { type: "role", roleId: draft.roleId, durationSeconds: duration } }
        : { problem: "missing", field: "role" };
    case "boost":
      if (draft.boostPercent === null) return { problem: "missing", field: "boost-percent" };
      if (duration === null) return { problem: "missing", field: "duration" };

      return {
        effect: {
          type: "boost",
          targets: draft.boostTarget === "all" ? (["work", "daily", "interest"] as const) : ([draft.boostTarget] as readonly BoostTarget[]),
          percent: draft.boostPercent,
          durationSeconds: duration,
        },
      };
    case "money": {
      const min = draft.moneyMin;
      const max = draft.moneyMax ?? min;

      return min === null || max === null ? { problem: "missing", field: "money-min" } : { effect: { type: "money", min, max } };
    }
    case "work_reset":
      return { effect: { type: "work_reset" } };
    case "tax_shield":
      return duration === null ? { problem: "missing", field: "duration" } : { effect: { type: "tax_shield", durationSeconds: duration } };
    default:
      return { problem: "missing", field: "effect" };
  }
}

/** Les brouillons de l'éditeur d'article. */
export class ItemDraftStore extends DraftStore<ItemDraft> {}
