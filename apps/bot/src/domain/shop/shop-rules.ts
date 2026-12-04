import { EconomyError } from "@/domain/economy/economy-error.ts";
import { ledgerMutation } from "@/domain/economy/ledger.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import type {
  BoostTarget,
  EffectKind,
  ItemEffect,
  MemberContext,
  MemberEffect,
  PurchaseRecord,
  ShopItem,
  ShopPlanner,
  ShopState,
  ShopWrites,
} from "@/domain/shop/shop-types.ts";

/** Règles de la boutique : fonctions pures, sans horloge ni hasard cachés (tout est passé en paramètre). */

/** Quantité maximale d'un achat ou d'une revente. */
export const MAX_QUANTITY = 100;

const DAY_MS = 86_400_000;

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

function assertQuantity(quantity: number): void {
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

/** Les rôles Discord et les boosts concernés par un effet : ce qui doit exister pour qu'il s'applique. */
export function effectRole(effect: ItemEffect): string | null {
  return effect.type === "role" ? effect.roleId : null;
}

const kindOfTarget = (target: BoostTarget): EffectKind => `boost_${target}`;

/**
 * Prolonge un boost ou une protection : la durée s'additionne à ce qui reste, le multiplicateur le plus fort des deux
 * s'applique, plafonné par le réglage du serveur. Renvoie les lignes à écrire.
 */
export function mergeEffects(
  existing: readonly MemberEffect[],
  guildId: string,
  memberId: string,
  kinds: readonly EffectKind[],
  percent: number,
  durationSeconds: number,
  maxPercent: number,
  now: Date,
): MemberEffect[] {
  return kinds.map((kind) => {
    const current = existing.find((effect) => effect.kind === kind && effect.expiresAt > now);
    const base = current ? current.expiresAt.getTime() : now.getTime();
    const wanted = Math.min(Math.max(percent, 100), maxPercent);

    return {
      guildId,
      memberId,
      kind,
      percent: current ? Math.max(current.percent, wanted) : wanted,
      expiresAt: new Date(base + durationSeconds * 1000),
    };
  });
}

/** Ce que produit l'application d'un effet : boosts écrits, rôle à donner côté Discord, argent versé. */
export type AppliedEffect = Readonly<{
  effects: readonly MemberEffect[];
  role: Readonly<{ roleId: string; durationSeconds: number | null }> | null;
  money: number;
}>;

export const NO_EFFECT: AppliedEffect = { effects: [], role: null, money: 0 };

export function boostEffect(
  effect: Extract<ItemEffect, { type: "boost" }>,
  state: ShopState,
  guildId: string,
  memberId: string,
  now: Date,
): MemberEffect[] {
  return mergeEffects(
    state.effects,
    guildId,
    memberId,
    effect.targets.map(kindOfTarget),
    effect.percent,
    effect.durationSeconds,
    state.settings.boostMaxPercent,
    now,
  );
}

export function shieldEffect(
  effect: Extract<ItemEffect, { type: "tax_shield" }>,
  state: ShopState,
  guildId: string,
  memberId: string,
  now: Date,
): MemberEffect[] {
  return mergeEffects(state.effects, guildId, memberId, ["tax_shield"], 100, effect.durationSeconds, 100, now);
}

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
    const mutation = ledgerMutation(account, "spend", total, `shop:buy:${itemId}`, key, now, { wallet: account.wallet - total }, {
      moves: [{ pool: "reserve", amount: total, reason: "shop:buy" }],
    });

    return {
      result: { purchase, item, total, role: applied.role, effects: applied.effects, walletAfter: mutation.account.wallet },
      mutation,
      writes,
    };
  };
}

function applyAtPurchase(item: ShopItem, state: ShopState, guildId: string, memberId: string, now: Date): AppliedEffect {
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
export function planSell(args: {
  guildId: string;
  itemId: string;
  quantity: number;
  key: string;
  now: Date;
}): ShopPlanner<SellOutcome> {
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

    const mutation = ledgerMutation(account, "earn", payout, `shop:sell:${itemId}`, key, now, { wallet: account.wallet + payout }, {
      moves: [{ pool: "reserve", amount: -payout, reason: "shop:sell" }],
    });

    return {
      result: { item, quantity, payout, walletAfter: mutation.account.wallet },
      mutation,
      writes: { inventory: [{ itemId, delta: -quantity }] },
    };
  };
}

export type UseOutcome = Readonly<{
  item: ShopItem;
  effect: ItemEffect;
  effects: readonly MemberEffect[];
  role: AppliedEffect["role"];
  money: number;
  walletAfter: number;
}>;

/** Utilise un exemplaire : il quitte l'inventaire et son effet s'applique (rôle laissé au Discord de l'appelant). */
export function planUse(args: {
  guildId: string;
  memberId: string;
  itemId: string;
  key: string;
  now: Date;
  random: () => number;
}): ShopPlanner<UseOutcome> {
  const { guildId, memberId, itemId, key, now, random } = args;

  return (state, account, pools) => {
    const item = state.items.get(itemId);

    if (!item || item.guildId !== guildId) {
      throw new ShopError("item_not_found");
    }

    if ((state.inventory.get(itemId) ?? 0) < 1) {
      throw new ShopError("not_owned", { available: 0 });
    }

    const { effect } = item;
    const writes: ShopWrites = { inventory: [{ itemId, delta: -1 }] };
    const base = { item, effect, walletAfter: account.wallet };

    switch (effect.type) {
      case "none":
        throw new ShopError("not_usable");
      case "role":
        return { result: { ...base, effects: [], role: { roleId: effect.roleId, durationSeconds: effect.durationSeconds }, money: 0 }, writes };
      case "boost": {
        const effects = boostEffect(effect, state, guildId, memberId, now);

        return { result: { ...base, effects, role: null, money: 0 }, writes: { ...writes, effects } };
      }
      case "tax_shield": {
        const effects = shieldEffect(effect, state, guildId, memberId, now);

        return { result: { ...base, effects, role: null, money: 0 }, writes: { ...writes, effects } };
      }
      case "work_reset": {
        if (!account.lastWorkAt) {
          throw new ShopError("nothing_to_reset");
        }

        return {
          result: { ...base, effects: [], role: null, money: 0 },
          mutation: { account: { ...account, lastWorkAt: null }, entry: null },
          writes,
        };
      }
      case "money": {
        const drawn = effect.min + Math.floor(random() * (effect.max - effect.min + 1));
        const paid = Math.min(drawn, pools.reserve);

        if (paid <= 0) {
          throw new EconomyError("reserve_short", { available: pools.reserve });
        }

        const mutation = ledgerMutation(account, "earn", paid, `shop:use:${itemId}`, key, now, { wallet: account.wallet + paid }, {
          moves: [{ pool: "reserve", amount: -paid, reason: "shop:chest" }],
        });

        return { result: { ...base, effects: [], role: null, money: paid, walletAfter: mutation.account.wallet }, mutation, writes };
      }
    }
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
    const mutation = ledgerMutation(account, "earn", purchase.total, `shop:refund:${purchase.itemId}`, key, now, {
      wallet: account.wallet + purchase.total,
    }, { moves: [{ pool: "reserve", amount: -purchase.total, reason: "shop:refund" }] });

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

/** Pourcentage de gain d'un boost actif (100 = aucun) : le plus fort des boosts non expirés pour cette cible. */
export function boostPercentOf(effects: readonly MemberEffect[], target: BoostTarget, now: Date): number {
  return effects
    .filter((effect) => effect.kind === kindOfTarget(target) && effect.expiresAt > now)
    .reduce((best, effect) => Math.max(best, effect.percent), 100);
}

/** Le bonus d'un gain de `base` pièces avec un boost de `percent` % (150 → la moitié de `base`, arrondie à l'inférieur). */
export const boostBonus = (base: number, percent: number): number => Math.floor((base * Math.max(percent - 100, 0)) / 100);
