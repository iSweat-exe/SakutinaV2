import { and, asc, desc, eq, gt, inArray, isNull, lte, lt, sql } from "drizzle-orm";

import type { BoostTarget } from "@/domain/economy/economy-effects.ts";
import { ShopError } from "@/domain/shop/shop-error.ts";
import type { RunOptions, ShopSales, ShopStore } from "@/domain/shop/shop-store.ts";
import {
  DEFAULT_SHOP_SETTINGS,
  type EffectKind,
  type InventoryStack,
  type ItemEffect,
  type ItemKind,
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
import type { Database } from "@/database/postgres/connection.ts";
import { transactIn, type Tx } from "@/database/postgres/repositories/postgres-economy-store.ts";
import {
  memberEffect,
  shopCategory,
  shopInventory,
  shopItem,
  shopPurchase,
  shopRoleGrant,
  shopSettings,
} from "@/database/postgres/schema/index.ts";

type ItemRow = typeof shopItem.$inferSelect;
type PurchaseRow = typeof shopPurchase.$inferSelect;
type EffectRow = typeof memberEffect.$inferSelect;
type GrantRow = typeof shopRoleGrant.$inferSelect;

/**
 * Boutique sur PostgreSQL. Ordre de verrouillage, partout le même : les opérations du membre (verrou consultatif),
 * puis les articles (par identifiant), puis son compte et les caisses du serveur (comme `PostgresEconomyStore`).
 */
export class PostgresShopStore implements ShopStore {
  constructor(private readonly db: Database) {}

  async settings(guildId: string): Promise<ShopSettings> {
    const [row] = await this.db.select().from(shopSettings).where(eq(shopSettings.guildId, guildId));

    return row ? { enabled: row.enabled, resalePercent: row.resalePercent, boostMaxPercent: row.boostMaxPercent } : DEFAULT_SHOP_SETTINGS;
  }

  async saveSettings(guildId: string, settings: ShopSettings): Promise<ShopSettings> {
    const values = {
      enabled: settings.enabled,
      resalePercent: settings.resalePercent,
      boostMaxPercent: settings.boostMaxPercent,
      updatedAt: new Date(),
    };

    await this.db
      .insert(shopSettings)
      .values({ guildId, ...values })
      .onConflictDoUpdate({ target: shopSettings.guildId, set: values });

    return settings;
  }

  async categories(guildId: string): Promise<readonly ShopCategory[]> {
    const rows = await this.db
      .select()
      .from(shopCategory)
      .where(eq(shopCategory.guildId, guildId))
      .orderBy(asc(shopCategory.position), asc(shopCategory.name));

    return rows.map(toCategory);
  }

  async categoryNamed(guildId: string, name: string): Promise<ShopCategory> {
    const find = async () => {
      const [row] = await this.db
        .select()
        .from(shopCategory)
        .where(and(eq(shopCategory.guildId, guildId), sql`lower(${shopCategory.name}) = lower(${name})`));

      return row;
    };
    const found = await find();

    if (found) {
      return toCategory(found);
    }

    await this.db.insert(shopCategory).values({ id: crypto.randomUUID(), guildId, name }).onConflictDoNothing();

    return toCategory((await find())!);
  }

  async deleteCategory(guildId: string, categoryId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(shopCategory)
      .where(and(eq(shopCategory.guildId, guildId), eq(shopCategory.id, categoryId)))
      .returning({ id: shopCategory.id });

    return deleted.length > 0;
  }

  async items(guildId: string, options: Readonly<{ includeArchived?: boolean }> = {}): Promise<readonly ShopItem[]> {
    const rows = await this.db
      .select()
      .from(shopItem)
      .where(options.includeArchived ? eq(shopItem.guildId, guildId) : and(eq(shopItem.guildId, guildId), isNull(shopItem.archivedAt)))
      .orderBy(asc(shopItem.position), asc(shopItem.createdAt), asc(shopItem.id));

    return rows.map(toItem);
  }

  async item(guildId: string, itemId: string): Promise<ShopItem | null> {
    const [row] = await this.db
      .select()
      .from(shopItem)
      .where(and(eq(shopItem.guildId, guildId), eq(shopItem.id, itemId)));

    return row ? toItem(row) : null;
  }

  async saveItem(item: ShopItem): Promise<ShopItem> {
    const { id, guildId, createdAt, ...rest } = item;
    const values = { ...rest, effect: rest.effect, updatedAt: new Date() };

    await this.db
      .insert(shopItem)
      .values({ id, guildId, createdAt, ...values })
      .onConflictDoUpdate({ target: shopItem.id, set: values, setWhere: eq(shopItem.guildId, guildId) });

    return item;
  }

  async inventory(guildId: string, memberId: string, at: Date): Promise<MemberInventory> {
    const stacks = await this.db
      .select({ item: shopItem, quantity: shopInventory.quantity })
      .from(shopInventory)
      .innerJoin(shopItem, eq(shopItem.id, shopInventory.itemId))
      .where(and(eq(shopInventory.guildId, guildId), eq(shopInventory.memberId, memberId)))
      .orderBy(asc(shopItem.name));
    const effects = await this.db
      .select()
      .from(memberEffect)
      .where(and(eq(memberEffect.guildId, guildId), eq(memberEffect.memberId, memberId), gt(memberEffect.expiresAt, at)));
    const grants = await this.db
      .select()
      .from(shopRoleGrant)
      .where(and(eq(shopRoleGrant.guildId, guildId), eq(shopRoleGrant.memberId, memberId)));

    return {
      stacks: stacks.map((row): InventoryStack => ({ item: toItem(row.item), quantity: row.quantity })),
      effects: effects.map(toEffect),
      roleGrants: grants.map(toGrant),
    };
  }

  run<T>(guildId: string, memberId: string, key: string, options: RunOptions, plan: ShopPlanner<T>): Promise<ShopRun<T>> {
    return this.db.transaction(async (tx) => {
      await lockMember(tx, guildId, memberId);

      const ids = [...new Set(options.itemIds)].sort();
      const locked =
        ids.length === 0
          ? []
          : await tx
              .select()
              .from(shopItem)
              .where(and(eq(shopItem.guildId, guildId), inArray(shopItem.id, ids)))
              .orderBy(asc(shopItem.id))
              .for("update");
      const items = new Map(locked.map((row) => [row.id, toItem(row)]));
      // Les objets exigés par les articles demandés : lus pour leur nom, sans verrou.
      const needed = [
        ...new Set(
          [...items.values()].flatMap((item) => (item.requiredItemId && !items.has(item.requiredItemId) ? [item.requiredItemId] : [])),
        ),
      ];

      if (needed.length > 0) {
        for (const row of await tx
          .select()
          .from(shopItem)
          .where(and(eq(shopItem.guildId, guildId), inArray(shopItem.id, needed)))) {
          items.set(row.id, toItem(row));
        }
      }

      const [settingsRow] = await tx.select().from(shopSettings).where(eq(shopSettings.guildId, guildId));
      const inventoryRows = await tx
        .select()
        .from(shopInventory)
        .where(and(eq(shopInventory.guildId, guildId), eq(shopInventory.memberId, memberId)));
      const purchasedRows =
        ids.length === 0
          ? []
          : await tx
              .select({ itemId: shopPurchase.itemId, quantity: sql<number>`coalesce(sum(${shopPurchase.quantity}), 0)::int` })
              .from(shopPurchase)
              .where(
                and(
                  eq(shopPurchase.guildId, guildId),
                  eq(shopPurchase.memberId, memberId),
                  inArray(shopPurchase.itemId, ids),
                  isNull(shopPurchase.refundedAt),
                ),
              )
              .groupBy(shopPurchase.itemId);
      const effectRows = await tx
        .select()
        .from(memberEffect)
        .where(and(eq(memberEffect.guildId, guildId), eq(memberEffect.memberId, memberId)));
      const [purchaseRow] = options.purchaseId
        ? await tx
            .select()
            .from(shopPurchase)
            .where(and(eq(shopPurchase.guildId, guildId), eq(shopPurchase.id, options.purchaseId)))
        : [];
      const state: ShopState = {
        settings: settingsRow
          ? { enabled: settingsRow.enabled, resalePercent: settingsRow.resalePercent, boostMaxPercent: settingsRow.boostMaxPercent }
          : DEFAULT_SHOP_SETTINGS,
        items,
        inventory: new Map(inventoryRows.map((row) => [row.itemId, row.quantity])),
        purchased: new Map(purchasedRows.map((row) => [row.itemId, row.quantity])),
        effects: effectRows.map(toEffect),
        purchase: purchaseRow ? toPurchase(purchaseRow) : null,
      };
      let planned: ShopPlan<T> | null = null;
      const outcome = await transactIn(
        tx,
        guildId,
        memberId,
        key,
        (account, pools) => {
          planned = plan(state, account, pools);

          return planned.mutation ?? null;
        },
        { at: options.at },
      );

      if (outcome.replayed || !planned) {
        return { replayed: true, result: null };
      }

      const done: ShopPlan<T> = planned;

      await writeShop(tx, guildId, memberId, done.writes, options.at);

      return { replayed: false, result: done.result };
    });
  }

  async adjust(guildId: string, memberId: string, itemId: string, delta: number, at: Date): Promise<number> {
    return this.db.transaction(async (tx) => {
      await lockMember(tx, guildId, memberId);

      return changeInventory(tx, guildId, memberId, itemId, delta, at);
    });
  }

  async move(guildId: string, fromId: string, toId: string, itemId: string, quantity: number, at: Date): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Dans l'ordre des identifiants : deux dons croisés ne s'attendent jamais l'un l'autre.
      for (const id of [fromId, toId].sort()) {
        await lockMember(tx, guildId, id);
      }

      await changeInventory(tx, guildId, fromId, itemId, -quantity, at);
      await changeInventory(tx, guildId, toId, itemId, quantity, at);
    });
  }

  async saveRoleGrant(grant: RoleGrant): Promise<RoleGrant> {
    const [row] = await this.db
      .insert(shopRoleGrant)
      .values(grant)
      .onConflictDoUpdate({
        target: [shopRoleGrant.guildId, shopRoleGrant.memberId, shopRoleGrant.roleId],
        set: { expiresAt: grant.expiresAt },
      })
      .returning();

    return toGrant(row!);
  }

  async roleGrantOf(guildId: string, memberId: string, roleId: string): Promise<RoleGrant | null> {
    const [row] = await this.db
      .select()
      .from(shopRoleGrant)
      .where(and(eq(shopRoleGrant.guildId, guildId), eq(shopRoleGrant.memberId, memberId), eq(shopRoleGrant.roleId, roleId)));

    return row ? toGrant(row) : null;
  }

  async dueRoleGrants(at: Date, limit: number): Promise<readonly RoleGrant[]> {
    const rows = await this.db
      .select()
      .from(shopRoleGrant)
      .where(lte(shopRoleGrant.expiresAt, at))
      .orderBy(asc(shopRoleGrant.expiresAt))
      .limit(limit);

    return rows.map(toGrant);
  }

  async removeRoleGrant(id: string): Promise<void> {
    await this.db.delete(shopRoleGrant).where(eq(shopRoleGrant.id, id));
  }

  async purchase(guildId: string, purchaseId: string): Promise<PurchaseRecord | null> {
    const [row] = await this.db
      .select()
      .from(shopPurchase)
      .where(and(eq(shopPurchase.guildId, guildId), eq(shopPurchase.id, purchaseId)));

    return row ? toPurchase(row) : null;
  }

  async sales(guildId: string, since: Date): Promise<ShopSales> {
    const live = and(eq(shopPurchase.guildId, guildId), isNull(shopPurchase.refundedAt), sql`${shopPurchase.createdAt} >= ${since}`);
    const [totals] = await this.db
      .select({
        revenue: sql<number>`coalesce(sum(${shopPurchase.total}), 0)::bigint`,
        orders: sql<number>`count(*)::int`,
        units: sql<number>`coalesce(sum(${shopPurchase.quantity}), 0)::int`,
      })
      .from(shopPurchase)
      .where(live);
    const top = await this.db
      .select({
        itemId: shopPurchase.itemId,
        name: sql<string>`max(${shopPurchase.itemName})`,
        units: sql<number>`sum(${shopPurchase.quantity})::int`,
        revenue: sql<number>`sum(${shopPurchase.total})::bigint`,
      })
      .from(shopPurchase)
      .where(live)
      .groupBy(shopPurchase.itemId)
      .orderBy(desc(sql`sum(${shopPurchase.total})`), asc(shopPurchase.itemId))
      .limit(5);

    return {
      revenue: Number(totals?.revenue ?? 0),
      orders: Number(totals?.orders ?? 0),
      units: Number(totals?.units ?? 0),
      top: top.map((row) => ({ itemId: row.itemId, name: row.name, units: Number(row.units), revenue: Number(row.revenue) })),
    };
  }

  async forget(guildId: string, memberId: string): Promise<readonly RoleGrant[]> {
    return this.db.transaction(async (tx) => {
      await lockMember(tx, guildId, memberId);

      const grants = await tx
        .delete(shopRoleGrant)
        .where(and(eq(shopRoleGrant.guildId, guildId), eq(shopRoleGrant.memberId, memberId)))
        .returning();

      await tx.delete(shopInventory).where(and(eq(shopInventory.guildId, guildId), eq(shopInventory.memberId, memberId)));
      await tx.delete(shopPurchase).where(and(eq(shopPurchase.guildId, guildId), eq(shopPurchase.memberId, memberId)));
      await tx.delete(memberEffect).where(and(eq(memberEffect.guildId, guildId), eq(memberEffect.memberId, memberId)));

      return grants.map(toGrant);
    });
  }

  async purgeExpired(before: Date): Promise<number> {
    const deleted = await this.db
      .delete(memberEffect)
      .where(lt(memberEffect.expiresAt, before))
      .returning({ guildId: memberEffect.guildId });

    return deleted.length;
  }

  async boostPercent(guildId: string, memberId: string, target: BoostTarget, at: Date): Promise<number> {
    const [row] = await this.db
      .select({ percent: sql<number>`coalesce(max(${memberEffect.percent}), 100)::int` })
      .from(memberEffect)
      .where(
        and(
          eq(memberEffect.guildId, guildId),
          eq(memberEffect.memberId, memberId),
          eq(memberEffect.kind, `boost_${target}`),
          gt(memberEffect.expiresAt, at),
        ),
      );

    return row?.percent ?? 100;
  }

  async boostsOf(guildId: string, target: BoostTarget, at: Date): Promise<ReadonlyMap<string, number>> {
    const rows = await this.db
      .select({ memberId: memberEffect.memberId, percent: memberEffect.percent })
      .from(memberEffect)
      .where(and(eq(memberEffect.guildId, guildId), eq(memberEffect.kind, `boost_${target}`), gt(memberEffect.expiresAt, at)));

    return new Map(rows.map((row) => [row.memberId, row.percent]));
  }

  async shielded(guildId: string, at: Date): Promise<ReadonlySet<string>> {
    const rows = await this.db
      .select({ memberId: memberEffect.memberId })
      .from(memberEffect)
      .where(and(eq(memberEffect.guildId, guildId), eq(memberEffect.kind, "tax_shield"), gt(memberEffect.expiresAt, at)));

    return new Set(rows.map((row) => row.memberId));
  }
}

/** Verrou consultatif de transaction : les opérations de boutique d'un même membre s'exécutent l'une après l'autre. */
async function lockMember(tx: Tx, guildId: string, memberId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`shop:${guildId}:${memberId}`}))`);
}

/** Change la quantité d'un objet ; la ligne disparaît à zéro. Refuse de passer sous zéro. */
async function changeInventory(tx: Tx, guildId: string, memberId: string, itemId: string, delta: number, at: Date): Promise<number> {
  const [row] = await tx
    .select()
    .from(shopInventory)
    .where(and(eq(shopInventory.guildId, guildId), eq(shopInventory.memberId, memberId), eq(shopInventory.itemId, itemId)))
    .for("update");
  const next = (row?.quantity ?? 0) + delta;

  if (next < 0) {
    throw new ShopError("not_owned", { available: row?.quantity ?? 0 });
  }

  if (!row) {
    if (next > 0) {
      await tx.insert(shopInventory).values({ guildId, memberId, itemId, quantity: next, acquiredAt: at });
    }
  } else if (next === 0) {
    await tx
      .delete(shopInventory)
      .where(and(eq(shopInventory.guildId, guildId), eq(shopInventory.memberId, memberId), eq(shopInventory.itemId, itemId)));
  } else {
    await tx
      .update(shopInventory)
      .set({ quantity: next })
      .where(and(eq(shopInventory.guildId, guildId), eq(shopInventory.memberId, memberId), eq(shopInventory.itemId, itemId)));
  }

  return next;
}

async function writeShop(tx: Tx, guildId: string, memberId: string, writes: ShopWrites, at: Date): Promise<void> {
  for (const change of writes.stock ?? []) {
    await tx
      .update(shopItem)
      .set({ stock: sql`${shopItem.stock} + ${change.delta}` })
      .where(and(eq(shopItem.guildId, guildId), eq(shopItem.id, change.itemId), sql`${shopItem.stock} is not null`));
  }

  for (const change of writes.inventory ?? []) {
    await changeInventory(tx, guildId, memberId, change.itemId, change.delta, at);
  }

  if (writes.purchase) {
    await tx.insert(shopPurchase).values(writes.purchase);
  }

  if (writes.refundedPurchaseId) {
    await tx
      .update(shopPurchase)
      .set({ refundedAt: at })
      .where(and(eq(shopPurchase.guildId, guildId), eq(shopPurchase.id, writes.refundedPurchaseId)));
  }

  for (const effect of writes.effects ?? []) {
    await tx
      .insert(memberEffect)
      .values(effect)
      .onConflictDoUpdate({
        target: [memberEffect.guildId, memberEffect.memberId, memberEffect.kind],
        set: { percent: effect.percent, expiresAt: effect.expiresAt },
      });
  }
}

const toCategory = (row: typeof shopCategory.$inferSelect): ShopCategory => ({
  id: row.id,
  guildId: row.guildId,
  name: row.name,
  position: row.position,
});

function toItem(row: ItemRow): ShopItem {
  return {
    id: row.id,
    guildId: row.guildId,
    categoryId: row.categoryId,
    name: row.name,
    description: row.description,
    icon: row.icon,
    imageUrl: row.imageUrl,
    kind: row.kind as ItemKind,
    price: row.price,
    effect: row.effect as ItemEffect,
    stock: row.stock,
    maxPerMember: row.maxPerMember,
    availableFrom: row.availableFrom,
    availableUntil: row.availableUntil,
    requiredRoleId: row.requiredRoleId,
    requiredDays: row.requiredDays,
    requiredItemId: row.requiredItemId,
    transferable: row.transferable,
    sellable: row.sellable,
    active: row.active,
    archivedAt: row.archivedAt,
    position: row.position,
    createdAt: row.createdAt,
  };
}

const toEffect = (row: EffectRow): MemberEffect => ({
  guildId: row.guildId,
  memberId: row.memberId,
  kind: row.kind as EffectKind,
  percent: row.percent,
  expiresAt: row.expiresAt,
});

const toGrant = (row: GrantRow): RoleGrant => ({
  id: row.id,
  guildId: row.guildId,
  memberId: row.memberId,
  roleId: row.roleId,
  expiresAt: row.expiresAt,
});

function toPurchase(row: PurchaseRow): PurchaseRecord {
  return {
    id: row.id,
    guildId: row.guildId,
    memberId: row.memberId,
    itemId: row.itemId,
    itemName: row.itemName,
    kind: row.kind as ItemKind,
    quantity: row.quantity,
    unitPrice: row.unitPrice,
    total: row.total,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt,
    refundedAt: row.refundedAt,
  };
}
