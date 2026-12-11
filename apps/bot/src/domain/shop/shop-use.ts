import { EconomyError } from "@/domain/economy/economy-error.ts";
import { ledgerMutation } from "@/domain/economy/ledger.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import type { ItemEffect, MemberEffect, ShopItem, ShopPlanner, ShopWrites } from "@/domain/shop/shop-types.ts";
import { type AppliedEffect, boostEffect, shieldEffect } from "@/domain/shop/shop-effects.ts";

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
        return {
          result: { ...base, effects: [], role: { roleId: effect.roleId, durationSeconds: effect.durationSeconds }, money: 0 },
          writes,
        };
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

        const mutation = ledgerMutation(
          account,
          "earn",
          paid,
          `shop:use:${itemId}`,
          key,
          now,
          { wallet: account.wallet + paid },
          {
            moves: [{ pool: "reserve", amount: -paid, reason: "shop:chest" }],
          },
        );

        return { result: { ...base, effects: [], role: null, money: paid, walletAfter: mutation.account.wallet }, mutation, writes };
      }
    }
  };
}
