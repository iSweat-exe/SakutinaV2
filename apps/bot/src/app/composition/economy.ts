import type { Client } from "discord.js";

import { ItemDraftStore } from "@/discord/shop-admin/item-draft.ts";
import type { CoreContext, EconomyContext } from "@/discord/handler-context.ts";
import { createShopRoleCheck } from "@/discord/roles/role-gateway.ts";
import { createShopRoles } from "@/domain/shop/shop-roles.ts";
import type { RoleGrantService } from "@/domain/roles/role-grant-service.ts";
import { closeAllGames, secureRandom } from "@/domain/casino/casino-rules.ts";
import { CosmeticService } from "@/domain/casino/cosmetic-service.ts";
import { CasinoService } from "@/domain/casino/casino-service.ts";
import { combineEffects } from "@/domain/economy/economy-effects.ts";
import { ObservedEconomyStore, type EntryListener } from "@/domain/economy/observed-store.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { QuoteService } from "@/domain/market/quote-service.ts";
import { ShopService } from "@/domain/shop/shop-service.ts";
import { MarriageEffects } from "@/domain/social/marriage-effects.ts";
import { SocialService } from "@/domain/social/social-service.ts";
import { defaultQuoteSources } from "@/http/stock-sources.ts";
import { randomNekosGif } from "@/shared/nekos-best.ts";
import type { Storage } from "../storage.ts";

/** Argent : économie, boutique, mariage (bonus du daily), bourse et casino. */
export function composeEconomy(
  storage: Storage,
  client: Client,
  { guildService }: Pick<CoreContext, "guildService">,
  roleGrants: RoleGrantService,
): EconomyContext {
  // La boutique accorde boosts et protections que l'économie respecte : elle lui est donnée comme source d'effets.
  const shopService = new ShopService(storage.shopStore, createShopRoles(createShopRoleCheck(client), roleGrants));
  // Interactions, mariage et GIF. Le mariage accorde en plus un bonus à la récompense quotidienne : source d'effets de l'économie.
  const socialService = new SocialService(storage.socialStore, { random: (action) => randomNekosGif(action) });
  // Le stockage est observé : la progression compte travaux, paiements et parties sans que l'économie la connaisse.
  const observed = new ObservedEconomyStore(storage.economyStore);
  const economyService = new EconomyService(
    observed,
    () => new Date(),
    Math.random,
    combineEffects(shopService, new MarriageEffects(storage.socialStore)),
  );

  return {
    economyService,
    cosmeticService: new CosmeticService(storage.cosmeticStore, economyService),
    observeEconomy: (listener: EntryListener) => observed.listen(listener),
    shopService,
    itemDrafts: new ItemDraftStore(),
    socialService,
    quoteService: new QuoteService(defaultQuoteSources(), storage.quoteStore),
    // Casino coupé : tous les jeux fermés ; chaque jeu garde son propre réglage pour la réouverture.
    casinoService: new CasinoService(economyService, secureRandom, async (guildId) => {
      const settings = await guildService.settings(guildId);

      return settings.modules.casino ? settings.casino : closeAllGames(settings.casino);
    }),
  };
}
