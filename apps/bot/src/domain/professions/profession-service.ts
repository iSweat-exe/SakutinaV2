import { EconomyError } from "@/domain/economy/economy-error.ts";
import { ledgerMutation } from "@/domain/economy/ledger.ts";
import { itemOf, neighboursOf, PROFESSIONS, professionOf, productsOf } from "@/domain/professions/catalog.ts";
import { pressureAt, pricePercent, quoteSale, unitPrice, type SaleQuote } from "@/domain/professions/pricing.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import { levelOf, MAX_BATCH, PAYOUT_MAX_PERCENT } from "@/domain/professions/profession-rules.ts";
import type { ProfessionStore, TradeRun } from "@/domain/professions/profession-store.ts";
import type { MarketEntry, ProfessionItem, ProfessionPlan, ProfessionState } from "@/domain/professions/profession-types.ts";

export type Clock = () => Date;

/** Les produits d'un métier avec leur prix du moment : ce que montre `/job market`. */
export type Quote = Readonly<{ item: ProfessionItem; percent: number; price: number }>;

export type StackView = Readonly<{ item: ProfessionItem; quantity: number; value: number }>;

export type InventoryView = Readonly<{ stacks: readonly StackView[]; total: number }>;

export type ProfessionStatus = Readonly<{ professionId: string; unlocked: boolean; xp: number; level: number; unlockPrice: number }>;

export type SaleResult = Readonly<{ item: ProfessionItem; quote: SaleQuote; requested: number; walletAfter: number }>;

/** Ce que rapporte « tout vendre » : les ventes réellement faites, leur total et le portefeuille après la dernière. */
export type SellAllResult = Readonly<{ sales: readonly SaleResult[]; total: number; walletAfter: number }>;

export type BuyResult = Readonly<{ item: ProfessionItem; quantity: number; cost: number; walletAfter: number }>;

export type UnlockResult = Readonly<{ professionId: string; price: number; walletAfter: number }>;

/** Prix du moment de chaque produit d'un métier, d'après la pression de vente du serveur. */
export function quotesOf(professionId: string, market: ReadonlyMap<string, MarketEntry>, at: Date): readonly Quote[] {
  return productsOf(professionId).map((item) => {
    const percent = pricePercent(
      pressureAt(market.get(item.id), at),
      neighboursOf(item).map((other) => pressureAt(market.get(other.id), at)),
    );

    return { item, percent, price: unitPrice(item.basePrice, percent) };
  });
}

function requireMembership(state: ProfessionState, professionId: string): number {
  const xp = state.memberships.get(professionId);

  if (xp === undefined) {
    throw new ProfessionError("not_unlocked", { professionId });
  }

  return levelOf(xp);
}

function assertQuantity(quantity: number): void {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_BATCH) {
    throw new ProfessionError("invalid_quantity", { max: MAX_BATCH });
  }
}

/**
 * Cœur commun des métiers : accès, inventaire, achat d'intrants, vente au marché du serveur. Il ne connaît aucun métier en
 * particulier (tout vient du catalogue) ; le jeu propre à un métier est dans `farming.ts`, `fishing.ts` et leurs services.
 * Circuit fermé : les achats et les accès vont à la réserve, les ventes sont payées par la réserve, jamais au-delà de
 * ce qu'elle contient (et d'une part bornée de son solde).
 */
export class ProfessionService {
  constructor(
    private readonly store: ProfessionStore,
    private readonly clock: Clock = () => new Date(),
  ) {}

  /** Chaque métier avec l'accès, l'expérience et le niveau du membre. */
  async overview(guildId: string, memberId: string): Promise<readonly ProfessionStatus[]> {
    const state = await this.store.state(guildId, memberId);

    return PROFESSIONS.map((profession) => {
      const xp = state.memberships.get(profession.id);

      return {
        professionId: profession.id,
        unlocked: xp !== undefined,
        xp: xp ?? 0,
        level: levelOf(xp ?? 0),
        unlockPrice: profession.unlockPrice,
      };
    });
  }

  /** Ressources du membre : intrants et produits, avec la valeur de revente du moment. */
  async inventory(guildId: string, memberId: string): Promise<InventoryView> {
    const state = await this.store.state(guildId, memberId);
    const now = this.clock();
    const stacks: StackView[] = [];

    for (const profession of PROFESSIONS) {
      for (const item of profession.items) {
        const quantity = state.inventory.get(item.id) ?? 0;

        if (quantity <= 0) {
          continue;
        }

        const value =
          item.kind === "product"
            ? quoteSale(
                item.basePrice,
                pressureAt(state.market.get(item.id), now),
                neighboursOf(item).map((other) => pressureAt(state.market.get(other.id), now)),
                Math.min(quantity, MAX_BATCH),
              ).total
            : 0;

        stacks.push({ item, quantity, value });
      }
    }

    return { stacks, total: stacks.reduce((sum, stack) => sum + stack.value, 0) };
  }

  /** Les prix du marché du serveur, par métier. */
  async market(guildId: string): Promise<ReadonlyArray<Readonly<{ professionId: string; quotes: readonly Quote[] }>>> {
    const market = await this.store.market(guildId);
    const now = this.clock();

    return PROFESSIONS.map((profession) => ({ professionId: profession.id, quotes: quotesOf(profession.id, market, now) }));
  }

  /** Débloque un métier : l'accès se paie une fois, à la réserve du serveur. */
  async unlock(guildId: string, memberId: string, professionId: string, key: string): Promise<TradeRun<UnlockResult>> {
    const profession = professionOf(professionId);

    if (!profession) {
      throw new ProfessionError("unknown_profession", { professionId });
    }

    const now = this.clock();

    return this.store.trade(guildId, memberId, key, { at: now, itemIds: [] }, (state, account): ProfessionPlan<UnlockResult> => {
      if (state.memberships.has(profession.id)) {
        throw new ProfessionError("already_unlocked", { professionId });
      }

      if (account.wallet < profession.unlockPrice) {
        throw new EconomyError("insufficient_funds", { available: account.wallet });
      }

      const mutation = ledgerMutation(
        account,
        "spend",
        profession.unlockPrice,
        `profession:unlock:${profession.id}`,
        key,
        now,
        { wallet: account.wallet - profession.unlockPrice },
        { moves: [{ pool: "reserve", amount: profession.unlockPrice, reason: "profession:unlock" }] },
      );

      return {
        writes: { unlock: [profession.id] },
        mutation,
        result: { professionId, price: profession.unlockPrice, walletAfter: mutation.account.wallet },
      };
    });
  }

  /** Achète des intrants (graines, appâts) à prix fixe : l'argent va à la réserve. */
  async buy(guildId: string, memberId: string, itemId: string, quantity: number, key: string): Promise<TradeRun<BuyResult>> {
    const item = itemOf(itemId);

    if (!item || item.kind !== "input") {
      throw new ProfessionError("unknown_item", { itemId });
    }

    assertQuantity(quantity);
    const now = this.clock();
    const cost = item.basePrice * quantity;

    return this.store.trade(guildId, memberId, key, { at: now, itemIds: [] }, (state, account): ProfessionPlan<BuyResult> => {
      const level = requireMembership(state, item.professionId);

      if (level < item.minLevel) {
        throw new ProfessionError("level_required", { level: item.minLevel, itemId });
      }

      if (account.wallet < cost) {
        throw new EconomyError("insufficient_funds", { available: account.wallet });
      }

      const mutation = ledgerMutation(
        account,
        "spend",
        cost,
        `profession:buy:${item.id}`,
        key,
        now,
        { wallet: account.wallet - cost },
        { moves: [{ pool: "reserve", amount: cost, reason: "profession:input" }] },
      );

      return {
        writes: { inventory: [{ itemId, delta: quantity }] },
        mutation,
        result: { item, quantity, cost, walletAfter: mutation.account.wallet },
      };
    });
  }

  /**
   * Vend un produit à la réserve du serveur au prix du marché. `"all"` vend tout le stock (jusqu'au plafond de quantité
   * et de versement) ; une quantité précise que la réserve ne peut pas payer d'un coup est refusée.
   */
  async sell(guildId: string, memberId: string, itemId: string, quantity: number | "all", key: string): Promise<TradeRun<SaleResult>> {
    const item = itemOf(itemId);

    if (!item || item.kind !== "product") {
      throw new ProfessionError("unknown_item", { itemId });
    }

    if (quantity !== "all") {
      assertQuantity(quantity);
    }

    const now = this.clock();

    return this.store.trade(
      guildId,
      memberId,
      key,
      { at: now, itemIds: [item.id] },
      (state, account, pools): ProfessionPlan<SaleResult> => {
        const owned = state.inventory.get(item.id) ?? 0;
        const wanted = quantity === "all" ? Math.min(owned, MAX_BATCH) : quantity;

        if (owned <= 0 || owned < wanted) {
          throw new ProfessionError("not_enough_items", { available: owned, itemId });
        }

        // Une vente ne retire jamais plus qu'une part du solde de la réserve : la caisse du serveur ne se vide pas d'un coup.
        const cap = Math.min(pools.reserve, Math.floor((pools.reserve * PAYOUT_MAX_PERCENT) / 100));
        const quote = quoteSale(
          item.basePrice,
          pressureAt(state.market.get(item.id), now),
          neighboursOf(item).map((other) => pressureAt(state.market.get(other.id), now)),
          wanted,
          cap,
        );

        if (quote.quantity === 0 || (quantity !== "all" && quote.quantity < wanted)) {
          throw new ProfessionError("payout_limit", { max: cap, available: quote.quantity });
        }

        const mutation = ledgerMutation(
          account,
          "earn",
          quote.total,
          `profession:sell:${item.id}`,
          key,
          now,
          { wallet: account.wallet + quote.total },
          { moves: [{ pool: "reserve", amount: -quote.total, reason: "profession:sale" }] },
        );

        return {
          writes: {
            inventory: [{ itemId: item.id, delta: -quote.quantity }],
            market: [{ itemId: item.id, pressureMilli: quote.pressureAfterMilli }],
          },
          mutation,
          result: { item, quote, requested: wanted, walletAfter: mutation.account.wallet },
        };
      },
    );
  }

  /**
   * Vend tous les produits du membre, un par un : une denrée que la réserve ne peut pas payer n'empêche pas de vendre les
   * autres. Chaque vente a sa clé (`<key>:<denrée>`), donc rejouer l'ensemble ne repaie rien.
   */
  async sellAll(guildId: string, memberId: string, key: string): Promise<SellAllResult> {
    const inventory = await this.inventory(guildId, memberId);
    const sales: SaleResult[] = [];

    for (const stack of inventory.stacks.filter((entry) => entry.item.kind === "product")) {
      try {
        const run = await this.sell(guildId, memberId, stack.item.id, "all", `${key}:${stack.item.id}`);

        if (!run.replayed) {
          sales.push(run.result);
        }
      } catch (error) {
        if (!(error instanceof ProfessionError)) {
          throw error;
        }
      }
    }

    return { sales, total: sales.reduce((sum, sale) => sum + sale.quote.total, 0), walletAfter: sales.at(-1)?.walletAfter ?? 0 };
  }

  /** `/me forget` : accès, inventaire, parcelles et ligne de pêche du membre. L'argent déjà gagné reste dans son compte (effacé par l'économie). */
  forget(guildId: string, memberId: string): Promise<void> {
    return this.store.forget(guildId, memberId);
  }

  /** Purge les lignes de pêche terminées depuis plus d'un jour (le délai entre deux lancers est de quelques secondes). */
  purgeFinished(before: Date): Promise<number> {
    return this.store.purgeFinishedCasts(before);
  }
}
