"use client";

import { useState } from "react";
import type { ShopResult } from "@/app/servers/[guildId]/shop/actions";
import { changeItemState, saveShopCategory, saveShopSettings } from "@/app/servers/[guildId]/shop/actions";
import { KIND_LABELS, effectSummary, itemLabel } from "@/components/shop/shop-helpers";
import { number } from "@/lib/format";
import { SHOP_LIMITS, type Shop, type ShopItem, type ShopMemberHit, type ShopSales } from "@/lib/panel-db/shop/shop-schema";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  Icon,
  Input,
  KpiStrip,
  PageHeader,
  Range,
  SaveStatus,
  Segmented,
  Switch,
  Tag,
  Tile,
  useAutoSave,
  useToast,
  type IconName,
} from "@/v2";
import { ShopItemModal } from "./shop-item-modal";
import { ShopMembers } from "./shop-members";
import { ShopSalesView } from "./shop-sales";

type Tab = "catalogue" | "sales" | "members" | "settings";

const KIND_ICON: Record<ShopItem["kind"], IconName> = { role: "users", boost: "bolt", object: "box", consumable: "gift" };

/** Catalogue, sales, members' inventories and settings. Settings autosave; the rest act on a click and say so in a toast. */
export function ShopView({
  guildId,
  serverName,
  shop: initial,
  sales,
  holders,
}: Readonly<{ guildId: string; serverName: string; shop: Shop; sales: ShopSales; holders: ShopMemberHit[] }>) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("catalogue");
  const [shop, setShop] = useState(initial);
  const [editing, setEditing] = useState<ShopItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [archiving, setArchiving] = useState<ShopItem | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [resale, setResale] = useState(initial.settings.resalePercent);
  const [boost, setBoost] = useState(initial.settings.boostMaxPercent);
  const visible = shop.items.filter((item) => item.active).length;

  const state = useAutoSave(
    { resale, boost },
    async (value) => {
      const result = await saveShopSettings(guildId, { resalePercent: value.resale, boostMaxPercent: value.boost });
      if (!result.ok) throw new Error(result.message);
      setShop(result.data);
    },
    { label: "shop settings" },
  );

  /** Runs one action and reports it in a toast; `undo` puts the previous state back. */
  function act<T>(key: string, work: () => Promise<ShopResult<T>>, done: (data: T) => void, ok: string, undo?: () => void): void {
    void work().then((result) => {
      if (!result.ok) return toast.bad(result.message, { key });
      done(result.data);
      toast.ok(ok, { key, undo });
    });
  }

  const flipItem = (item: ShopItem, active: boolean): void =>
    act(
      `shop-${item.id}`,
      () => changeItemState(guildId, item.id, { active }),
      setShop,
      `${item.name} ${active ? "shown" : "hidden"}`,
      () => flipItem(item, !active),
    );

  const flipShop = (enabled: boolean): void =>
    act(
      "shop-open",
      () => saveShopSettings(guildId, { enabled }),
      setShop,
      enabled ? "The shop is open" : "The shop is closed",
      () => flipShop(!enabled),
    );

  return (
    <div className="pg-shop">
      <PageHeader title="Shop" description={`${serverName} · What members can buy with server coins`}>
        <SaveStatus state={state} />
      </PageHeader>
      {!shop.settings.enabled && (
        <Banner
          tone="warn"
          title="The shop is closed"
          action={
            <Button variant="soft" onClick={() => flipShop(true)}>
              Open it
            </Button>
          }
        >
          Members cannot buy anything until you open it.
        </Banner>
      )}
      <KpiStrip
        items={[
          { label: "Items in the shop", value: number(visible), context: `${shop.items.length - visible} hidden` },
          { label: "Revenue, 30 days", value: number(sales.revenue), context: `${number(sales.orders)} orders` },
          { label: "Units sold, 30 days", value: number(sales.units), context: `${number(sales.refunds)} refunded` },
        ]}
      />
      <div className="shseg">
        <Segmented
          label="Shop view"
          value={tab}
          onChange={setTab}
          options={[
            { value: "catalogue", label: "Catalogue" },
            { value: "sales", label: "Sales" },
            { value: "members", label: "Members" },
            { value: "settings", label: "Settings" },
          ]}
        />
      </div>

      {tab === "catalogue" && (
        <>
          <section aria-label="Catalogue">
            <div className="sh">
              <div>
                <h2 className="t">Catalogue</h2>
                <p>{shop.items.length} items. Switch one off to hide it from the shop.</p>
              </div>
              <Button icon="plus" onClick={() => setCreating(true)}>
                New item
              </Button>
            </div>
            {shop.items.length === 0 ? (
              <EmptyState icon="bag" title="The shop is empty" hint="Add the first item." />
            ) : (
              shop.items.map((item) => {
                const category = shop.categories.find((entry) => entry.id === item.categoryId)?.name;
                return (
                  <div className={item.active ? "shr" : "shr off"} key={item.id}>
                    <Tile icon={KIND_ICON[item.kind]} accent={item.active} />
                    <span className="grow">
                      <b>
                        {itemLabel(item)}
                        {category && <Tag>{category}</Tag>}
                        <Tag>{KIND_LABELS[item.kind]}</Tag>
                      </b>
                      <small>{item.description || effectSummary(item.effect)}</small>
                    </span>
                    <span className="pr">{number(item.price)}</span>
                    <span className="sd">
                      {number(item.unitsSold)} sold{item.stock !== null ? ` · ${number(item.stock)} left` : ""}
                    </span>
                    <Button variant="quiet" icon="pen" onClick={() => setEditing(item)}>
                      Edit
                    </Button>
                    <button type="button" className="shib" aria-label={`Archive ${item.name}`} onClick={() => setArchiving(item)}>
                      <Icon name="trash" />
                    </button>
                    <Switch checked={item.active} label={`${item.name} shown in the shop`} onChange={(next) => flipItem(item, next)} />
                  </div>
                );
              })
            )}
          </section>
          <section className="sub2" aria-label="Categories">
            <div className="sh">
              <div>
                <h2 className="t">Categories</h2>
                <p>Deleting keeps the items.</p>
              </div>
            </div>
            <div className="chps">
              {shop.categories.length === 0 && <span className="shnone">No category yet.</span>}
              {shop.categories.map((category) => (
                <span className="chp" key={category.id}>
                  {category.name} <span className="mono">{category.items}</span>
                  <button
                    type="button"
                    aria-label={`Delete ${category.name}`}
                    onClick={() =>
                      act(
                        `shop-cat-${category.id}`,
                        () => saveShopCategory(guildId, { id: category.id, remove: true }),
                        setShop,
                        "Category deleted",
                      )
                    }
                  >
                    <Icon name="x" />
                  </button>
                </span>
              ))}
            </div>
            <form
              className="shcat"
              onSubmit={(event) => {
                event.preventDefault();
                if (!categoryName.trim()) return;
                act(
                  "shop-cat",
                  () => saveShopCategory(guildId, { name: categoryName }),
                  (next) => {
                    setShop(next);
                    setCategoryName("");
                  },
                  "Category added",
                );
              }}
            >
              <Input
                aria-label="New category name"
                placeholder="New category"
                maxLength={SHOP_LIMITS.categoryMax}
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
              />
              <Button type="submit" disabled={!categoryName.trim()}>
                Add
              </Button>
            </form>
          </section>
        </>
      )}

      {tab === "sales" && <ShopSalesView guildId={guildId} initial={sales} unit={shop.currencyName.toLowerCase()} />}
      {tab === "members" && <ShopMembers guildId={guildId} shop={shop} holders={holders} />}

      {tab === "settings" && (
        <section className="shset" aria-label="Shop settings">
          <div className="sh">
            <div>
              <h2 className="t">Shop settings</h2>
              <p>Changes are saved as you make them.</p>
            </div>
          </div>
          <div className="ecrow">
            <span className="grow">
              <b>Shop open</b>
              <small>Off: no purchases</small>
            </span>
            <Switch checked={shop.settings.enabled} label="Shop open" onChange={flipShop} />
          </div>
          <div className="ecrow">
            <span className="grow">
              <b>Resale price</b>
              <small>Refund when members sell an item back</small>
            </span>
            <Range label="Resale price" min={0} max={100} step={5} value={resale} text={`${resale}%`} onChange={setResale} />
          </div>
          <div className="ecrow">
            <span className="grow">
              <b>Largest boost</b>
              <small>150 = ×1.5</small>
            </span>
            <Range label="Largest boost" min={100} max={1000} step={10} value={boost} text={`${boost}%`} onChange={setBoost} />
          </div>
        </section>
      )}

      {(creating || editing) && (
        <ShopItemModal
          key={editing?.id ?? "new"}
          guildId={guildId}
          shop={shop}
          item={editing}
          onSaved={(next, name) => {
            setShop(next);
            toast.ok(editing ? `${name} saved` : `${name} added to the shop`, { key: "shop-item" });
            setEditing(null);
            setCreating(false);
          }}
          onClose={() => {
            setEditing(null);
            setCreating(false);
          }}
        />
      )}
      <ConfirmDialog
        open={archiving !== null}
        danger
        title={`Archive ${archiving?.name ?? ""}?`}
        description="Members who own it keep it, but it leaves the shop for good."
        confirmLabel="Archive"
        onClose={() => setArchiving(null)}
        onConfirm={() => {
          const item = archiving;
          setArchiving(null);
          if (item) act(`shop-${item.id}`, () => changeItemState(guildId, item.id, { archive: true }), setShop, `${item.name} archived`);
        }}
      />
    </div>
  );
}
