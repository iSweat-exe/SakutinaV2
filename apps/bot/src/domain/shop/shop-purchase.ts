import { EconomyError } from "@/domain/economy/economy-error.ts";
import { ledgerMutation } from "@/domain/economy/ledger.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import type {
  MemberContext,
  MemberEffect,
  PurchaseRecord,
  ShopItem,
  ShopPlanner,
  ShopState,
  ShopWrites,
} from "@/domain/shop/shop-types.ts";
import { assertQuantity, assertRequirements, isAvailable, isStackable, totalPrice } from "@/domain/shop/shop-rules.ts";
import { type AppliedEffect, NO_EFFECT, boostEffect } from "@/domain/shop/shop-effects.ts";

export type PurchaseOutcome = Readonly<{
  purchase: PurchaseRecord;
  item: ShopItem;
  total: number;
  /** Rôle à donner sur Discord après le paiement. */
  role: AppliedEffect["role"];
  /** Boost ou protection activés par l'achat. */
  effects: readonly MemberEffect[];
  walletAfter: number;
}>;

export type PurchaseRequest = Readonly<{
  guildId: string;
  memberId: string;
  itemId: string;
  quantity: number;
  member: MemberContext;
  key: string;
  now: Date;
}>;

/**
 * Achat : vérifie ouverture, disponibilité, stock, limite par membre, prérequis et solde, puis débite le membre au
 * profit de la réserve (circuit fermé), retire le stock et range l'article dans l'inventaire — ou l'applique tout de
 * suite pour un boost, ou prépare le rôle pour un rôle.
 */
export function planPurchase(request: PurchaseRequest): ShopPlanner<PurchaseOutcome> {
  const { guildId, memberId, itemId, quantity, member, key, now } = request;

  return (state, account) => {
    const item = state.items.get(itemId);

    if (!item || item.guildId !== guildId) {
      throw new ShopError("item_not_found");
    }

    if (!state.settings.enabled) {
      throw new ShopError("shop_closed");
    }

    assertQuantity(quantity);

    if (!isAvailable(item, now)) {
      throw new ShopError("item_unavailable");
    }

    if (!isStackable(item) && quantity !== 1) {
      throw new ShopError("invalid_quantity", { max: 1 });
    }

    if (item.stock !== null && item.stock < quantity) {
      throw new ShopError("sold_out", { available: item.stock });
    }

    const bought = state.purchased.get(itemId) ?? 0;

    if (item.maxPerMember !== null && bought + quantity > item.maxPerMember) {
      throw new ShopError("limit_reached", { max: item.maxPerMember, available: Math.max(item.maxPerMember - bought, 0) });
    }

    assertRequirements(item, state, member, now);

    const total = totalPrice(item, quantity);

    if (total > account.wallet) {
      throw new EconomyError("insufficient_funds", { available: account.wallet });
    }

    const purchase: PurchaseRecord = {
      id: crypto.randomUUID(),
      guildId,
      memberId,
      itemId,
      itemName: item.name,
      kind: item.kind,
      quantity,
      unitPrice: item.price,
      total,
      idempotencyKey: key,
      createdAt: now,
      refundedAt: null,
    };
    const applied: AppliedEffect = isStackable(item) ? NO_EFFECT : applyAtPurchase(item, state, guildId, memberId, now);
    const writes: ShopWrites = {
      ...(item.stock !== null ? { stock: [{ itemId, delta: -quantity }] } : {}),
      ...(isStackable(item) ? { inventory: [{ itemId, delta: quantity }] } : {}),
      purchase,
      ...(applied.effects.length ? { effects: applied.effects } : {}),
    };
    const mutation = ledgerMutation(
      account,
      "spend",
      total,
      `shop:buy:${itemId}`,
      key,
      now,
      { wallet: account.wallet - total },
      {
        moves: [{ pool: "reserve", amount: total, reason: "shop:buy" }],
      },
    );

    return {
      result: { purchase, item, total, role: applied.role, effects: applied.effects, walletAfter: mutation.account.wallet },
      mutation,
      writes,
    };
  };
}

export function applyAtPurchase(item: ShopItem, state: ShopState, guildId: string, memberId: string, now: Date): AppliedEffect {
  const { effect } = item;

  if (effect.type === "role") {
    return { effects: [], role: { roleId: effect.roleId, durationSeconds: effect.durationSeconds }, money: 0 };
  }

  if (effect.type === "boost") {
    return { effects: boostEffect(effect, state, guildId, memberId, now), role: null, money: 0 };
  }

  return NO_EFFECT;
}

export type SellOutcome = Readonly<{ item: ShopItem; quantity: number; payout: number; walletAfter: number }>;

/** Revente au serveur : `resalePercent` % du prix, payés par la réserve (jamais au-delà de son solde). */
export function planSell(args: { guildId: string; itemId: string; quantity: number; key: string; now: Date }): ShopPlanner<SellOutcome> {
  const { guildId, itemId, quantity, key, now } = args;

  return (state, account, pools) => {
    const item = state.items.get(itemId);

    if (!item || item.guildId !== guildId) {
      throw new ShopError("item_not_found");
    }

    if (!state.settings.enabled) {
      throw new ShopError("shop_closed");
    }

    assertQuantity(quantity);

    if ((state.inventory.get(itemId) ?? 0) < quantity) {
      throw new ShopError("not_owned", { available: state.inventory.get(itemId) ?? 0 });
    }

    const payout = Math.floor((item.price * quantity * state.settings.resalePercent) / 100);

    if (!item.sellable || payout <= 0) {
      throw new ShopError("not_sellable");
    }

    if (payout > pools.reserve) {
      throw new EconomyError("reserve_short", { available: pools.reserve });
    }

    const mutation = ledgerMutation(
      account,
      "earn",
      payout,
      `shop:sell:${itemId}`,
      key,
      now,
      { wallet: account.wallet + payout },
      {
        moves: [{ pool: "reserve", amount: -payout, reason: "shop:sell" }],
      },
    );

    return {
      result: { item, quantity, payout, walletAfter: mutation.account.wallet },
      mutation,
      writes: { inventory: [{ itemId, delta: -quantity }] },
    };
  };
}

/** Rembourse un achat dont Discord a refusé le rôle : prix rendu par la réserve, stock remis, achat marqué. */
export function planRefund(args: { guildId: string; now: Date }): ShopPlanner<{ refunded: number }> {
  const { guildId, now } = args;

  return (state, account, pools) => {
    const purchase = state.purchase;

    if (!purchase || purchase.guildId !== guildId || purchase.refundedAt !== null) {
      throw new ShopError("item_not_found");
    }

    if (purchase.total > pools.reserve) {
      throw new EconomyError("reserve_short", { available: pools.reserve });
    }

    const item = state.items.get(purchase.itemId);
    const key = `shop:refund:${purchase.id}`;
    const mutation = ledgerMutation(
      account,
      "earn",
      purchase.total,
      `shop:refund:${purchase.itemId}`,
      key,
      now,
      {
        wallet: account.wallet + purchase.total,
      },
      { moves: [{ pool: "reserve", amount: -purchase.total, reason: "shop:refund" }] },
    );

    return {
      result: { refunded: purchase.total },
      mutation,
      writes: {
        ...(item && item.stock !== null ? { stock: [{ itemId: purchase.itemId, delta: purchase.quantity }] } : {}),
        refundedPurchaseId: purchase.id,
      },
    };
  };
}
