import { ShopError } from "@/domain/shop/shop-error.ts";
import type { MemberContext, ShopItem, ShopState } from "@/domain/shop/shop-types.ts";

/** Règles de la boutique : fonctions pures, sans horloge ni hasard cachés (tout est passé en paramètre). */

/** Règles de la boutique : fonctions pures, sans horloge ni hasard cachés (tout est passé en paramètre). */

/** Quantité maximale d'un achat ou d'une revente. */
export const MAX_QUANTITY = 100;

export const DAY_MS = 86_400_000;

/** Un article est en vente s'il est actif, non archivé et dans sa période de vente. */
export function isAvailable(item: ShopItem, now: Date): boolean {
  return (
    item.active &&
    item.archivedAt === null &&
    (item.availableFrom === null || item.availableFrom <= now) &&
    (item.availableUntil === null || item.availableUntil > now)
  );
}

/** Un rôle ou un boost s'applique à l'achat et ne se prend qu'à l'unité ; objets et consommables s'empilent. */
export const isStackable = (item: ShopItem): boolean => item.kind === "object" || item.kind === "consumable";

export function assertQuantity(quantity: number): void {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    throw new ShopError("invalid_quantity", { max: MAX_QUANTITY });
  }
}

/** Le prix d'un achat de `quantity` exemplaires. */
export const totalPrice = (item: ShopItem, quantity: number): number => item.price * quantity;

/** Prérequis de l'article : rôle, ancienneté, objet possédé. Lève `requirement_unmet` avec le premier manquant. */
export function assertRequirements(item: ShopItem, state: ShopState, member: MemberContext, now: Date): void {
  if (item.requiredRoleId && !member.roleIds.includes(item.requiredRoleId)) {
    throw new ShopError("requirement_unmet", { requirement: "role" });
  }

  if (item.requiredDays !== null) {
    const joined = member.joinedAt?.getTime();

    if (joined === undefined || now.getTime() - joined < item.requiredDays * DAY_MS) {
      throw new ShopError("requirement_unmet", { requirement: "days", days: item.requiredDays });
    }
  }

  if (item.requiredItemId && (state.inventory.get(item.requiredItemId) ?? 0) < 1) {
    throw new ShopError("requirement_unmet", { requirement: "item", itemName: state.items.get(item.requiredItemId)?.name });
  }
}
