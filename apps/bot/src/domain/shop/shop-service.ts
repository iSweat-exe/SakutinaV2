import type { EconomyEffects, BoostTarget } from "@/domain/economy/economy-effects.ts";
import { MAX_QUANTITY } from "@/domain/shop/shop-rules.ts";
import { planPurchase, planRefund, planSell, type PurchaseOutcome, type SellOutcome } from "@/domain/shop/shop-purchase.ts";
import { planUse, type UseOutcome } from "@/domain/shop/shop-use.ts";
import { normalizeItem, type ItemDraft } from "@/domain/shop/shop-catalog.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import type { ShopSales, ShopStore } from "@/domain/shop/shop-store.ts";
import type { MemberContext, MemberInventory, RoleGrant, ShopCategory, ShopItem, ShopSettings } from "@/domain/shop/shop-types.ts";

type Clock = () => Date;
type Random = () => number;

/** Ce que la boutique demande à Discord : un rôle utilisable, le donner, le retirer. L'adaptateur vit dans `discord/`. */
export interface RoleGateway {
  /** `ok` si le rôle existe et se trouve sous le plus haut rôle du bot. */
  check(guildId: string, roleId: string): Promise<"ok" | "missing" | "too_high">;
  /** `true` si le membre a le rôle à la fin. */
  add(guildId: string, memberId: string, roleId: string, reason: string): Promise<boolean>;
  /** `gone` : le membre ou le rôle n'existe plus (rien à retirer) ; `failed` : à réessayer. */
  remove(guildId: string, memberId: string, roleId: string, reason: string): Promise<"ok" | "gone" | "failed">;
}

export type Catalog = Readonly<{ settings: ShopSettings; categories: readonly ShopCategory[]; items: readonly ShopItem[] }>;

export type BuyResult = Readonly<{ replayed: true }> | (PurchaseOutcome & Readonly<{ replayed: false; roleExpiresAt: Date | null }>);

export type UseResult = Readonly<{ replayed: true }> | (UseOutcome & Readonly<{ replayed: false; roleExpiresAt: Date | null }>);

export type SellResult = Readonly<{ replayed: true }> | (SellOutcome & Readonly<{ replayed: false }>);

/**
 * La boutique d'un serveur. Aucune dépendance à Discord (le rôle passe par `RoleGateway`) : une dépense de la boutique ne
 * déclenche jamais de sanction. L'argent dépensé va à la réserve du serveur ; revente, coffre et remboursement la
 * débitent, jamais au-delà de son solde (circuit fermé).
 */
export class ShopService implements EconomyEffects {
  constructor(
    private readonly store: ShopStore,
    private readonly roles: RoleGateway,
    private readonly clock: Clock = () => new Date(),
    private readonly random: Random = Math.random,
  ) {}

  /* ---- Lecture ---- */

  async catalog(guildId: string): Promise<Catalog> {
    const [settings, categories, items] = await Promise.all([
      this.store.settings(guildId),
      this.store.categories(guildId),
      this.store.items(guildId),
    ]);

    return { settings, categories, items };
  }

  item(guildId: string, itemId: string): Promise<ShopItem | null> {
    return this.store.item(guildId, itemId);
  }

  settings(guildId: string): Promise<ShopSettings> {
    return this.store.settings(guildId);
  }

  inventory(guildId: string, memberId: string): Promise<MemberInventory> {
    return this.store.inventory(guildId, memberId, this.clock());
  }

  sales(guildId: string, since: Date): Promise<ShopSales> {
    return this.store.sales(guildId, since);
  }

  /* ---- Membres ---- */

  /** Achat. Pour un rôle, Discord est vérifié avant de payer et le prix est rendu si le rôle ne peut être donné. */
  async buy(guildId: string, memberId: string, itemId: string, quantity: number, member: MemberContext, key: string): Promise<BuyResult> {
    const now = this.clock();
    const item = await this.store.item(guildId, itemId);

    if (!item) {
      throw new ShopError("item_not_found");
    }

    if (item.effect.type === "role") {
      await this.assertRoleUsable(guildId, item.effect.roleId);
    }

    const run = await this.store.run(
      guildId,
      memberId,
      key,
      { at: now, itemIds: [itemId] },
      planPurchase({ guildId, memberId, itemId, quantity, member, key, now }),
    );

    if (run.replayed) {
      return { replayed: true };
    }

    const outcome = run.result;
    const roleExpiresAt = await this.giveRole(guildId, memberId, outcome.role, `Boutique : ${item.name}`, now, async () => {
      await this.refund(guildId, memberId, itemId, outcome.purchase.id);
    });

    return { ...outcome, replayed: false, roleExpiresAt };
  }

  async sell(guildId: string, memberId: string, itemId: string, quantity: number, key: string): Promise<SellResult> {
    const now = this.clock();
    const run = await this.store.run(
      guildId,
      memberId,
      key,
      { at: now, itemIds: [itemId] },
      planSell({ guildId, itemId, quantity, key, now }),
    );

    return run.replayed ? { replayed: true } : { ...run.result, replayed: false };
  }

  /** Utilise un exemplaire. Un rôle est vérifié avant, et l'exemplaire est rendu si Discord échoue. */
  async use(guildId: string, memberId: string, itemId: string, key: string): Promise<UseResult> {
    const now = this.clock();
    const item = await this.store.item(guildId, itemId);

    if (!item) {
      throw new ShopError("item_not_found");
    }

    if (item.effect.type === "role") {
      await this.assertRoleUsable(guildId, item.effect.roleId);
    }

    const run = await this.store.run(
      guildId,
      memberId,
      key,
      { at: now, itemIds: [itemId] },
      planUse({ guildId, memberId, itemId, key, now, random: this.random }),
    );

    if (run.replayed) {
      return { replayed: true };
    }

    const outcome = run.result;
    const roleExpiresAt = await this.giveRole(guildId, memberId, outcome.role, `Boutique : ${item.name}`, now, async () => {
      await this.store.adjust(guildId, memberId, itemId, 1, now);
    });

    return { ...outcome, replayed: false, roleExpiresAt };
  }

  /** Don d'un objet transférable à un autre membre. */
  async gift(guildId: string, fromId: string, toId: string, itemId: string, quantity: number): Promise<ShopItem> {
    if (fromId === toId) {
      throw new ShopError("self_gift");
    }

    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new ShopError("invalid_quantity", { max: MAX_QUANTITY });
    }

    const item = await this.store.item(guildId, itemId);

    if (!item) {
      throw new ShopError("item_not_found");
    }

    if (!item.transferable) {
      throw new ShopError("not_transferable");
    }

    await this.store.move(guildId, fromId, toId, itemId, quantity, this.clock());

    return item;
  }

  /** `/me forget` : tout ce que la boutique garde du membre ; ses rôles temporaires lui sont retirés. */
  async forget(guildId: string, memberId: string): Promise<void> {
    const grants = await this.store.forget(guildId, memberId);

    for (const grant of grants) {
      await this.roles.remove(guildId, memberId, grant.roleId, "Effacement des données").catch(() => "failed");
    }
  }

  /* ---- Tâches de fond ---- */

  /** Retire les rôles temporaires arrivés à échéance ; ceux que Discord a refusé de retirer sont réessayés. */
  async expireRoles(limit = 50): Promise<number> {
    const due = await this.store.dueRoleGrants(this.clock(), limit);
    let removed = 0;

    for (const grant of due) {
      const outcome = await this.roles
        .remove(grant.guildId, grant.memberId, grant.roleId, "Boutique : rôle expiré")
        .catch(() => "failed" as const);

      if (outcome !== "failed") {
        await this.store.removeRoleGrant(grant.id);
        removed += 1;
      }
    }

    return removed;
  }

  /** Efface les boosts expirés depuis plus d'un jour. */
  purgeExpired(): Promise<number> {
    return this.store.purgeExpired(new Date(this.clock().getTime() - 86_400_000));
  }

  /* ---- Administration ---- */

  /** Crée (`itemId` absent) ou modifie un article. */
  async saveItem(guildId: string, draft: ItemDraft, itemId?: string): Promise<ShopItem> {
    const previous = itemId ? await this.store.item(guildId, itemId) : null;

    if (itemId && !previous) {
      throw new ShopError("item_not_found");
    }

    if (draft.categoryId && !(await this.store.categories(guildId)).some((category) => category.id === draft.categoryId)) {
      throw new ShopError("invalid_item", { reason: "category" });
    }

    if (draft.requiredItemId && !(await this.store.item(guildId, draft.requiredItemId))) {
      throw new ShopError("invalid_item", { reason: "required_item" });
    }

    return this.store.saveItem(normalizeItem(guildId, previous?.id ?? crypto.randomUUID(), draft, this.clock(), previous ?? undefined));
  }

  /** Retire un article de la vente. Les membres qui le possèdent le gardent. */
  async archiveItem(guildId: string, itemId: string): Promise<ShopItem> {
    const item = await this.store.item(guildId, itemId);

    if (!item) {
      throw new ShopError("item_not_found");
    }

    return this.store.saveItem({ ...item, active: false, archivedAt: this.clock() });
  }

  async setActive(guildId: string, itemId: string, active: boolean): Promise<ShopItem> {
    const item = await this.store.item(guildId, itemId);

    if (!item || item.archivedAt) {
      throw new ShopError("item_not_found");
    }

    return this.store.saveItem({ ...item, active });
  }

  async setStock(guildId: string, itemId: string, stock: number | null): Promise<ShopItem> {
    const item = await this.store.item(guildId, itemId);

    if (!item) {
      throw new ShopError("item_not_found");
    }

    if (stock !== null && (!Number.isSafeInteger(stock) || stock < 0)) {
      throw new ShopError("invalid_item", { reason: "stock" });
    }

    return this.store.saveItem({ ...item, stock });
  }

  categoryNamed(guildId: string, name: string): Promise<ShopCategory> {
    const trimmed = name.trim();

    if (trimmed.length < 1 || trimmed.length > 40) {
      throw new ShopError("invalid_item", { reason: "category" });
    }

    return this.store.categoryNamed(guildId, trimmed);
  }

  saveSettings(guildId: string, settings: ShopSettings): Promise<ShopSettings> {
    if (
      !Number.isInteger(settings.resalePercent) ||
      settings.resalePercent < 0 ||
      settings.resalePercent > 100 ||
      !Number.isInteger(settings.boostMaxPercent) ||
      settings.boostMaxPercent < 100 ||
      settings.boostMaxPercent > 1000
    ) {
      throw new ShopError("invalid_item", { reason: "settings" });
    }

    return this.store.saveSettings(guildId, settings);
  }

  /** Donne (`delta` > 0) ou retire (`delta` < 0) des exemplaires à un membre ; renvoie sa nouvelle quantité. */
  async adjustInventory(guildId: string, memberId: string, itemId: string, delta: number): Promise<number> {
    if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > 10_000) {
      throw new ShopError("invalid_quantity", { max: 10_000 });
    }

    if (!(await this.store.item(guildId, itemId))) {
      throw new ShopError("item_not_found");
    }

    return this.store.adjust(guildId, memberId, itemId, delta, this.clock());
  }

  /* ---- Effets sur l'économie ---- */

  boostPercent(guildId: string, memberId: string, target: BoostTarget, at: Date): Promise<number> {
    return this.store.boostPercent(guildId, memberId, target, at);
  }

  boostsOf(guildId: string, target: BoostTarget, at: Date): Promise<ReadonlyMap<string, number>> {
    return this.store.boostsOf(guildId, target, at);
  }

  shielded(guildId: string, at: Date): Promise<ReadonlySet<string>> {
    return this.store.shielded(guildId, at);
  }

  /* ---- Interne ---- */

  private async assertRoleUsable(guildId: string, roleId: string): Promise<void> {
    const state = await this.roles.check(guildId, roleId);

    if (state !== "ok") {
      throw new ShopError("role_unavailable", { reason: state });
    }
  }

  /**
   * Donne un rôle sur Discord après le paiement. Un échec appelle `undo` (remboursement ou exemplaire rendu), puis lève
   * `role_failed`. Un rôle temporaire est enregistré (ou prolongé) pour être retiré à l'échéance ; un rôle permanent
   * annule une échéance en cours.
   */
  private async giveRole(
    guildId: string,
    memberId: string,
    role: Readonly<{ roleId: string; durationSeconds: number | null }> | null,
    reason: string,
    now: Date,
    undo: () => Promise<void>,
  ): Promise<Date | null> {
    if (!role) {
      return null;
    }

    const given = await this.roles.add(guildId, memberId, role.roleId, reason).catch(() => false);

    if (!given) {
      await undo();
      throw new ShopError("role_failed");
    }

    const existing = await this.store.roleGrantOf(guildId, memberId, role.roleId);

    if (role.durationSeconds === null) {
      if (existing) {
        await this.store.removeRoleGrant(existing.id);
      }

      return null;
    }

    const base = existing && existing.expiresAt > now ? existing.expiresAt.getTime() : now.getTime();
    const grant: RoleGrant = {
      id: existing?.id ?? crypto.randomUUID(),
      guildId,
      memberId,
      roleId: role.roleId,
      expiresAt: new Date(base + role.durationSeconds * 1000),
    };

    return (await this.store.saveRoleGrant(grant)).expiresAt;
  }

  private async refund(guildId: string, memberId: string, itemId: string, purchaseId: string): Promise<void> {
    const now = this.clock();

    await this.store.run(
      guildId,
      memberId,
      `shop:refund:${purchaseId}`,
      { at: now, itemIds: [itemId], purchaseId },
      planRefund({ guildId, now }),
    );
  }
}
