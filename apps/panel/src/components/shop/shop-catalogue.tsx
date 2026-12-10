"use client";

import { useState } from "react";
import { changeItemState, saveShopCategory } from "@/app/servers/[guildId]/manage/shop/actions";
import { Card, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Switch } from "@/components/ui/switch";
import { Tag } from "@/components/ui/tag";
import { number } from "@/lib/format";
import { SHOP_LIMITS, type Shop, type ShopItem } from "@/lib/panel-db/shop/shop-schema";
import { ShopItemForm } from "./shop-item-form";
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, KIND_LABELS, NoticeLine, effectSummary, itemLabel, useShopAction } from "./shop-ui";

/** Free categories: add, rename, delete (the items of a deleted category stay, uncategorised). */
function Categories({ guildId, shop, onShop }: Readonly<{ guildId: string; shop: Shop; onShop: (shop: Shop) => void }>) {
  const { pending, notice, run } = useShopAction();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  return (
    <Card labelledBy="h-cat" className="gap-3.5 px-5 py-[18px]">
      <div className="flex flex-col gap-1">
        <CardTitle id="h-cat" size={19}>
          Categories
        </CardTitle>
        <p className="m-0 text-[12.5px] leading-snug text-muted">Members browse the catalogue by category in Discord. Deleting a category keeps its items.</p>
      </div>

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {shop.categories.map((category) => (
          <li key={category.id} className="flex flex-wrap items-center gap-2">
            {editing?.id === category.id ? (
              <>
                <input
                  aria-label={`Rename ${category.name}`}
                  className="field min-w-0 flex-1"
                  maxLength={SHOP_LIMITS.categoryMax}
                  value={editing.name}
                  onChange={(e) => setEditing({ id: category.id, name: e.target.value })}
                />
                <button
                  type="button"
                  disabled={pending}
                  className={BTN_PRIMARY}
                  onClick={() => run(() => saveShopCategory(guildId, { id: category.id, name: editing.name }), (next) => { onShop(next); setEditing(null); }, "Category renamed.")}
                >
                  Save
                </button>
                <button type="button" className={BTN_GHOST} onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">{category.name}</span>
                <span className="text-[12.5px] text-muted">{number(category.items)} {category.items === 1 ? "item" : "items"}</span>
                <button type="button" className={BTN_GHOST} onClick={() => setEditing({ id: category.id, name: category.name })}>
                  Rename
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className={BTN_DANGER}
                  onClick={() => run(() => saveShopCategory(guildId, { id: category.id, remove: true }), onShop, `Category “${category.name}” deleted.`)}
                >
                  Delete
                </button>
              </>
            )}
          </li>
        ))}
        {shop.categories.length === 0 ? <li className="text-[13px] text-muted">No category yet: items are listed together.</li> : null}
      </ul>

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => saveShopCategory(guildId, { name }), (next) => { onShop(next); setName(""); }, "Category added.");
        }}
      >
        <input aria-label="New category name" className="field min-w-0 flex-1" placeholder="New category" maxLength={SHOP_LIMITS.categoryMax} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={pending || !name.trim()} className={BTN_PRIMARY}>
          Add category
        </button>
        <NoticeLine notice={notice} />
      </form>
    </Card>
  );
}

/** The catalogue: every item with its figures, a form to add or edit one, and the categories. */
export function ShopCatalogue({ guildId, shop, onShop }: Readonly<{ guildId: string; shop: Shop; onShop: (shop: Shop) => void }>) {
  const [editing, setEditing] = useState<ShopItem | "new" | null>(null);
  const { pending, notice, run } = useShopAction();
  const unit = shop.currencyName.toLowerCase();
  const categoryName = (item: ShopItem) => shop.categories.find((category) => category.id === item.categoryId)?.name;

  return (
    <>
      {editing ? (
        <Card labelledBy="h-form" className="gap-4 px-5 py-[18px]">
          <CardTitle id="h-form" size={19}>
            {editing === "new" ? "New item" : `Edit ${editing.name}`}
          </CardTitle>
          <ShopItemForm
            key={editing === "new" ? "new" : editing.id}
            guildId={guildId}
            shop={shop}
            item={editing === "new" ? null : editing}
            onSaved={(next) => {
              onShop(next);
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        </Card>
      ) : null}

      <Card labelledBy="h-items" className="gap-4 px-5 pt-[18px] pb-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle id="h-items">Items</CardTitle>
            <p className="m-0 max-w-[72ch] text-[12.5px] leading-snug text-muted">
              Money spent goes to the server reserve. A hidden item is not sold but stays here. Removing an item takes it off sale for good; members who own it keep it.
            </p>
          </div>
          <button type="button" className={BTN_PRIMARY} onClick={() => setEditing("new")}>
            New item
          </button>
        </div>

        {shop.items.length === 0 ? (
          <p className="m-0 text-sm text-muted">The shop is empty. Add a first item, or use /shop-admin add in Discord.</p>
        ) : (
          <DataTable head={["Item", "Type", `Price (${unit})`, "Stock", "Sold · revenue", "Owners", "On sale", ""]} minWidth={860}>
            {shop.items.map((item) => (
              <tr key={item.id}>
                <td>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold">{itemLabel(item)}</span>
                    <span className="text-[12px] text-muted">{[categoryName(item), effectSummary(item.effect)].filter(Boolean).join(" · ")}</span>
                  </div>
                </td>
                <td>
                  <Tag>{KIND_LABELS[item.kind]}</Tag>
                </td>
                <td>{number(item.price)}</td>
                <td>{item.stock === null ? "Unlimited" : item.stock === 0 ? "Sold out" : number(item.stock)}</td>
                <td>
                  {number(item.unitsSold)} · {number(item.revenue)}
                </td>
                <td>{number(item.owners)}</td>
                <td>
                  <Switch
                    label={`${item.name} is ${item.active ? "on sale" : "hidden"}`}
                    checked={item.active}
                    onChange={(next) => !pending && run(() => changeItemState(guildId, item.id, { active: next }), onShop, next ? `${item.name} is on sale.` : `${item.name} is hidden.`)}
                  />
                </td>
                <td>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" className={BTN_GHOST} onClick={() => setEditing(item)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      className={BTN_DANGER}
                      aria-label={`Remove ${item.name}`}
                      onClick={() => {
                        if (window.confirm(`Remove “${item.name}” from the shop for good? Members who own it keep it.`)) {
                          run(() => changeItemState(guildId, item.id, { archive: true }), onShop, `${item.name} was removed from the shop.`);
                        }
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
        <NoticeLine notice={notice} />
      </Card>

      <Categories guildId={guildId} shop={shop} onShop={onShop} />
    </>
  );
}
