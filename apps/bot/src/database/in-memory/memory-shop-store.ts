import type { BoostTarget } from "@/domain/economy/economy-effects.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import type { RunOptions, ShopSales, ShopStore } from "@/domain/shop/shop-store.ts";
import {
  DEFAULT_SHOP_SETTINGS,
  type MemberEffect,
  type MemberInventory,
  type PurchaseRecord,
  type RoleGrant,
  type ShopCategory,
  type ShopItem,
  type ShopPlan,
  type ShopPlanner,
  type ShopRun,
  type ShopSettings,
  type ShopState,
  type ShopWrites,
} from "@/domain/shop/shop-types.ts";
import type { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";

/** Boutique de développement et de test : perdue au redémarrage. Mêmes règles que la base. */
export class MemoryShopStore implements ShopStore {
  private readonly settingsByGuild = new Map<string, ShopSettings>();
  private readonly categoryList: ShopCategory[] = [];
  private readonly itemById = new Map<string, ShopItem>();
  /** `guild:member:item` → quantité. */
  private readonly inventoryRows = new Map<string, number>();
  private readonly purchases: PurchaseRecord[] = [];
  /** `guild:member:kind` → effet. */
  private readonly effectRows = new Map<string, MemberEffect>();
  private readonly grants: RoleGrant[] = [];

  constructor(private readonly economy: MemoryEconomyStore) {}

  async settings(guildId: string): Promise<ShopSettings> {
    return this.settingsByGuild.get(guildId) ?? DEFAULT_SHOP_SETTINGS;
  }

  async saveSettings(guildId: string, settings: ShopSettings): Promise<ShopSettings> {
    this.settingsByGuild.set(guildId, settings);

    return settings;
  }

  async categories(guildId: string): Promise<readonly ShopCategory[]> {
    return this.categoryList
      .filter((category) => category.guildId === guildId)
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  }

  async categoryNamed(guildId: string, name: string): Promise<ShopCategory> {
    const found = this.categoryList.find((category) => category.guildId === guildId && category.name.toLowerCase() === name.toLowerCase());

    if (found) {
      return found;
    }

    const created: ShopCategory = { id: crypto.randomUUID(), guildId, name, position: 0 };
    this.categoryList.push(created);

    return created;
  }

  async deleteCategory(guildId: string, categoryId: string): Promise<boolean> {
    const index = this.categoryList.findIndex((category) => category.guildId === guildId && category.id === categoryId);

    if (index < 0) {
      return false;
    }

    this.categoryList.splice(index, 1);

    for (const [id, item] of this.itemById) {
      if (item.categoryId === categoryId) {
        this.itemById.set(id, { ...item, categoryId: null });
      }
    }

    return true;
  }

  async items(guildId: string, options: Readonly<{ includeArchived?: boolean }> = {}): Promise<readonly ShopItem[]> {
    return [...this.itemById.values()]
      .filter((item) => item.guildId === guildId && (options.includeArchived || item.archivedAt === null))
      .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  }

  async item(guildId: string, itemId: string): Promise<ShopItem | null> {
    const item = this.itemById.get(itemId);

    return item && item.guildId === guildId ? item : null;
  }

  async saveItem(item: ShopItem): Promise<ShopItem> {
    const existing = this.itemById.get(item.id);

    if (existing && existing.guildId !== item.guildId) {
      throw new Error("item belongs to another guild");
    }

    this.itemById.set(item.id, item);

    return item;
  }

  async inventory(guildId: string, memberId: string, at: Date): Promise<MemberInventory> {
    const stacks = [...this.inventoryRows]
      .filter(([key]) => key.startsWith(`${guildId}:${memberId}:`))
      .flatMap(([key, quantity]) => {
        const item = this.itemById.get(key.slice(`${guildId}:${memberId}:`.length));

        return item ? [{ item, quantity }] : [];
      })
      .sort((a, b) => a.item.name.localeCompare(b.item.name));

    return {
      stacks,
      effects: this.effectsOf(guildId, memberId).filter((effect) => effect.expiresAt > at),
      roleGrants: this.grants.filter((grant) => grant.guildId === guildId && grant.memberId === memberId),
    };
  }

  async run<T>(guildId: string, memberId: string, key: string, options: RunOptions, plan: ShopPlanner<T>): Promise<ShopRun<T>> {
    let planned: ShopPlan<T> | null = null;
    const outcome = await this.economy.transactLoose(
      guildId,
      memberId,
      key,
      (account, pools) => {
        planned = plan(this.stateFor(guildId, memberId, options), account, pools);

        return planned.mutation ?? null;
      },
      { at: options.at },
      () => {
        if (planned) {
          this.write(guildId, memberId, planned.writes, options.at);
        }
      },
    );

    if (outcome.replayed || !planned) {
      return { replayed: true, result: null };
    }

    return { replayed: false, result: (planned as ShopPlan<T>).result };
  }

  async adjust(guildId: string, memberId: string, itemId: string, delta: number, at: Date): Promise<number> {
    return this.change(guildId, memberId, itemId, delta, at);
  }

  async move(guildId: string, fromId: string, toId: string, itemId: string, quantity: number, at: Date): Promise<void> {
    this.change(guildId, fromId, itemId, -quantity, at);
    this.change(guildId, toId, itemId, quantity, at);
  }

  async saveRoleGrant(grant: RoleGrant): Promise<RoleGrant> {
    const index = this.grants.findIndex(
      (entry) => entry.guildId === grant.guildId && entry.memberId === grant.memberId && entry.roleId === grant.roleId,
    );

    if (index >= 0) {
      const merged = { ...this.grants[index]!, expiresAt: grant.expiresAt };
      this.grants[index] = merged;

      return merged;
    }

    this.grants.push(grant);

    return grant;
  }

  async roleGrantOf(guildId: string, memberId: string, roleId: string): Promise<RoleGrant | null> {
    return this.grants.find((grant) => grant.guildId === guildId && grant.memberId === memberId && grant.roleId === roleId) ?? null;
  }

  async dueRoleGrants(at: Date, limit: number): Promise<readonly RoleGrant[]> {
    return this.grants
      .filter((grant) => grant.expiresAt <= at)
      .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
      .slice(0, limit);
  }

  async removeRoleGrant(id: string): Promise<void> {
    const index = this.grants.findIndex((grant) => grant.id === id);

    if (index >= 0) {
      this.grants.splice(index, 1);
    }
  }

  async purchase(guildId: string, purchaseId: string): Promise<PurchaseRecord | null> {
    return this.purchases.find((purchase) => purchase.guildId === guildId && purchase.id === purchaseId) ?? null;
  }

  async sales(guildId: string, since: Date): Promise<ShopSales> {
    const live = this.purchases.filter(
      (purchase) => purchase.guildId === guildId && purchase.refundedAt === null && purchase.createdAt >= since,
    );
    const byItem = new Map<string, { itemId: string; name: string; units: number; revenue: number }>();

    for (const purchase of live) {
      const row = byItem.get(purchase.itemId) ?? { itemId: purchase.itemId, name: purchase.itemName, units: 0, revenue: 0 };
      byItem.set(purchase.itemId, { ...row, units: row.units + purchase.quantity, revenue: row.revenue + purchase.total });
    }

    return {
      revenue: live.reduce((sum, purchase) => sum + purchase.total, 0),
      orders: live.length,
      units: live.reduce((sum, purchase) => sum + purchase.quantity, 0),
      top: [...byItem.values()].sort((a, b) => b.revenue - a.revenue || a.itemId.localeCompare(b.itemId)).slice(0, 5),
    };
  }

  async forget(guildId: string, memberId: string): Promise<readonly RoleGrant[]> {
    const removed = this.grants.filter((grant) => grant.guildId === guildId && grant.memberId === memberId);

    for (const grant of removed) {
      this.grants.splice(this.grants.indexOf(grant), 1);
    }

    for (const key of [...this.inventoryRows.keys()]) {
      if (key.startsWith(`${guildId}:${memberId}:`)) {
        this.inventoryRows.delete(key);
      }
    }

    for (let index = this.purchases.length - 1; index >= 0; index -= 1) {
      if (this.purchases[index]!.guildId === guildId && this.purchases[index]!.memberId === memberId) {
        this.purchases.splice(index, 1);
      }
    }

    for (const effect of this.effectsOf(guildId, memberId)) {
      this.effectRows.delete(`${guildId}:${memberId}:${effect.kind}`);
    }

    return removed;
  }

  async purgeExpired(before: Date): Promise<number> {
    let removed = 0;

    for (const [key, effect] of this.effectRows) {
      if (effect.expiresAt < before) {
        this.effectRows.delete(key);
        removed += 1;
      }
    }

    return removed;
  }

  async boostPercent(guildId: string, memberId: string, target: BoostTarget, at: Date): Promise<number> {
    const effect = this.effectRows.get(`${guildId}:${memberId}:boost_${target}`);

    return effect && effect.expiresAt > at ? effect.percent : 100;
  }

  async boostsOf(guildId: string, target: BoostTarget, at: Date): Promise<ReadonlyMap<string, number>> {
    return new Map(
      [...this.effectRows.values()]
        .filter((effect) => effect.guildId === guildId && effect.kind === `boost_${target}` && effect.expiresAt > at)
        .map((effect) => [effect.memberId, effect.percent]),
    );
  }

  async shielded(guildId: string, at: Date): Promise<ReadonlySet<string>> {
    return new Set(
      [...this.effectRows.values()]
        .filter((effect) => effect.guildId === guildId && effect.kind === "tax_shield" && effect.expiresAt > at)
        .map((effect) => effect.memberId),
    );
  }

  private effectsOf(guildId: string, memberId: string): MemberEffect[] {
    return [...this.effectRows.values()].filter((effect) => effect.guildId === guildId && effect.memberId === memberId);
  }

  private stateFor(guildId: string, memberId: string, options: RunOptions): ShopState {
    const items = new Map<string, ShopItem>();

    for (const id of options.itemIds) {
      const item = this.itemById.get(id);

      if (item && item.guildId === guildId) {
        items.set(id, item);

        if (item.requiredItemId && !items.has(item.requiredItemId)) {
          const required = this.itemById.get(item.requiredItemId);

          if (required && required.guildId === guildId) {
            items.set(required.id, required);
          }
        }
      }
    }

    const prefix = `${guildId}:${memberId}:`;
    const purchased = new Map<string, number>();

    for (const purchase of this.purchases) {
      if (purchase.guildId === guildId && purchase.memberId === memberId && purchase.refundedAt === null) {
        purchased.set(purchase.itemId, (purchased.get(purchase.itemId) ?? 0) + purchase.quantity);
      }
    }

    return {
      settings: this.settingsByGuild.get(guildId) ?? DEFAULT_SHOP_SETTINGS,
      items,
      inventory: new Map(
        [...this.inventoryRows].filter(([key]) => key.startsWith(prefix)).map(([key, quantity]) => [key.slice(prefix.length), quantity]),
      ),
      purchased,
      effects: this.effectsOf(guildId, memberId),
      purchase: options.purchaseId
        ? (this.purchases.find((entry) => entry.guildId === guildId && entry.id === options.purchaseId) ?? null)
        : null,
    };
  }

  private write(guildId: string, memberId: string, writes: ShopWrites, at: Date): void {
    for (const change of writes.stock ?? []) {
      const item = this.itemById.get(change.itemId);

      if (item && item.stock !== null) {
        this.itemById.set(item.id, { ...item, stock: item.stock + change.delta });
      }
    }

    for (const change of writes.inventory ?? []) {
      this.change(guildId, memberId, change.itemId, change.delta, at);
    }

    if (writes.purchase) {
      this.purchases.push(writes.purchase);
    }

    if (writes.refundedPurchaseId) {
      const index = this.purchases.findIndex((purchase) => purchase.id === writes.refundedPurchaseId);

      if (index >= 0) {
        this.purchases[index] = { ...this.purchases[index]!, refundedAt: at };
      }
    }

    for (const effect of writes.effects ?? []) {
      this.effectRows.set(`${effect.guildId}:${effect.memberId}:${effect.kind}`, effect);
    }
  }

  private change(guildId: string, memberId: string, itemId: string, delta: number, _at: Date): number {
    const key = `${guildId}:${memberId}:${itemId}`;
    const current = this.inventoryRows.get(key) ?? 0;
    const next = current + delta;

    if (next < 0) {
      throw new ShopError("not_owned", { available: current });
    }

    if (next === 0) {
      this.inventoryRows.delete(key);
    } else {
      this.inventoryRows.set(key, next);
    }

    return next;
  }
}
