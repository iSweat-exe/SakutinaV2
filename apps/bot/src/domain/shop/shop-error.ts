export type ShopErrorCode =
  | "shop_closed"
  | "item_not_found"
  /** Désactivé, archivé, ou hors de sa période de vente. */
  | "item_unavailable"
  | "sold_out"
  | "limit_reached"
  | "requirement_unmet"
  | "invalid_quantity"
  | "not_owned"
  | "not_sellable"
  | "not_transferable"
  | "not_usable"
  | "nothing_to_reset"
  | "self_gift"
  /** Rôle introuvable, ou placé au-dessus de celui du bot. */
  | "role_unavailable"
  /** Le bot n'a pas pu donner le rôle : l'achat est annulé. */
  | "role_failed"
  /** Le membre a déjà ce rôle de façon permanente : l'achat est annulé. */
  | "role_owned"
  | "invalid_item";

/** Refus métier attendu (pas un bug) : rien n'est écrit quand elle est levée. */
export class ShopError extends Error {
  constructor(
    readonly code: ShopErrorCode,
    readonly details: Readonly<{
      requirement?: "role" | "days" | "item";
      days?: number;
      itemName?: string;
      max?: number;
      available?: number;
      reason?: string;
    }> = {},
  ) {
    super(code);
    this.name = "ShopError";
  }
}
