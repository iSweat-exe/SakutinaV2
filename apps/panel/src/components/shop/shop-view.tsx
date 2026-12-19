"use client";

import { useState } from "react";
import { changeItemState, saveShopCategory, saveShopSettings } from "@/app/servers/[guildId]/shop/actions";
import { CountUp } from "@/components/dashboard/count-up";
import { StatTiles } from "@/components/kit/stat-tiles";
import {
  Archive,
  Box,
  Gift,
  Package,
  Pencil,
  Plus,
  Settings as Cog,
  ShoppingBag,
  Tag,
  Users,
  Wallet,
  Zap,
  History,
  type IconComponent,
} from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { IconTile } from "@/components/kit/icon-tile";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import type { Tint } from "@/components/kit/tint";

import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { number } from "@/lib/format";
import { SHOP_LIMITS, type Shop, type ShopItem, type ShopMemberHit, type ShopSales } from "@/lib/panel-db/shop/shop-schema";
import { KIND_LABELS, effectSummary, itemLabel, useShopAction } from "./shop-helpers";
import { ShopItemDialog } from "./shop-item-dialog";
import { ShopPlayers } from "./shop-players";
import { ShopSalesPanel } from "./shop-sales";
import { SwapLabel } from "@/components/kit/swap-label";

function Notice({ notice }: Readonly<{ notice: { tone: "ok" | "error"; text: string } | null }>) {
  return (
    <span role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
      {notice?.text ?? ""}
    </span>
  );
}

const KIND_STYLE: Record<string, Readonly<{ icon: IconComponent; tint: Tint }>> = {
  role: { icon: Users, tint: "violet" },
  boost: { icon: Zap, tint: "amber" },
  object: { icon: Box, tint: "blue" },
  consumable: { icon: Gift, tint: "rose" },
};

function ItemCard({
  guildId,
  item,
  shop,
  onShop,
  onEdit,
}: Readonly<{ guildId: string; item: ShopItem; shop: Shop; onShop: (shop: Shop) => void; onEdit: (item: ShopItem) => void }>) {
  const { pending, notice, run } = useShopAction();
  const category = shop.categories.find((entry) => entry.id === item.categoryId)?.name;
  const style = KIND_STYLE[item.kind] ?? { icon: Package, tint: "neutral" as Tint };

  return (
    <div className={`flex flex-col gap-3 rounded-xl border bg-card p-4 ${item.active ? "" : "opacity-60"}`}>
      <div className="flex items-start gap-3">
        <IconTile icon={style.icon} tint={style.tint} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{itemLabel(item)}</span>
          <span className="truncate text-xs text-muted-foreground">{effectSummary(item.effect)}</span>
        </div>
        <Switch
          aria-label={`${item.name} shown in the shop`}
          checked={item.active}
          disabled={pending}
          onCheckedChange={(active) => run(() => changeItemState(guildId, item.id, { active }), onShop, active ? "Shown." : "Hidden.")}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Status tint="amber">
          <Wallet size={12} /> {number(item.price)}
        </Status>
        <Status tint={style.tint}>{KIND_LABELS[item.kind]}</Status>
        {category ? (
          <Status>
            <Tag size={12} /> {category}
          </Status>
        ) : null}
      </div>
      <div className="mt-auto flex items-center justify-between border-t pt-3">
        <span className="text-xs text-muted-foreground tabular-nums">
          {number(item.unitsSold)} sold · {item.stock === null ? "no limit" : `${number(item.stock)} left`}
        </span>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => onEdit(item)}>
            <Pencil size={14} /> Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            aria-label={`Archive ${item.name}`}
            onClick={() => {
              if (window.confirm(`Archive ${item.name}? Members who own it keep it, but it leaves the shop for good.`)) {
                run(() => changeItemState(guildId, item.id, { archive: true }), onShop, "Archived.");
              }
            }}
          >
            <Archive size={14} />
          </Button>
        </div>
      </div>
      {notice?.tone === "error" ? <span className="text-xs text-danger">{notice.text}</span> : null}
    </div>
  );
}

function Categories({ guildId, shop, onShop }: Readonly<{ guildId: string; shop: Shop; onShop: (shop: Shop) => void }>) {
  const { pending, notice, run } = useShopAction();
  const [name, setName] = useState("");

  return (
    <Section icon={Tag} tint="blue" title="Categories" hint="Deleting keeps the items">
      <div className="flex flex-col gap-3">
        <ul className="flex flex-wrap gap-2">
          {shop.categories.length === 0 ? <li className="text-sm text-muted-foreground">No category yet.</li> : null}
          {shop.categories.map((category) => (
            <li key={category.id} className="flex max-w-full items-center gap-1 rounded-full border bg-muted/50 py-0.5 pr-1 pl-3 text-sm">
              <span className="min-w-0 truncate" title={category.name}>
                {category.name}
              </span>{" "}
              <span className="text-xs text-muted-foreground">{category.items}</span>
              <Button
                size="sm"
                variant="ghost"
                className="size-6 p-0 pointer-coarse:size-9"
                disabled={pending}
                aria-label={`Delete ${category.name}`}
                onClick={() => run(() => saveShopCategory(guildId, { id: category.id, remove: true }), onShop, "Category deleted.")}
              >
                ×
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim())
              run(
                () => saveShopCategory(guildId, { name }),
                (next) => {
                  onShop(next);
                  setName("");
                },
                "Category added.",
              );
          }}
        >
          <Input
            aria-label="New category name"
            placeholder="New category"
            maxLength={SHOP_LIMITS.categoryMax}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" disabled={pending || !name.trim()}>
            Add
          </Button>
        </form>
        <Notice notice={notice} />
      </div>
    </Section>
  );
}

function Settings({ guildId, shop, onShop }: Readonly<{ guildId: string; shop: Shop; onShop: (shop: Shop) => void }>) {
  const { pending, notice, run } = useShopAction();
  const [resale, setResale] = useState(String(shop.settings.resalePercent));
  const [boost, setBoost] = useState(String(shop.settings.boostMaxPercent));
  const resaleValue = Number(resale);
  const boostValue = Number(boost);
  const valid =
    Number.isInteger(resaleValue) &&
    resaleValue >= 0 &&
    resaleValue <= 100 &&
    Number.isInteger(boostValue) &&
    boostValue >= 100 &&
    boostValue <= 1000;
  const dirty = resaleValue !== shop.settings.resalePercent || boostValue !== shop.settings.boostMaxPercent;

  return (
    <SettingGroup title="Shop settings" icon={Cog} tint="neutral">
      <SettingRow label="Shop open" htmlFor="shop-enabled" hint="Off: no purchases">
        <Switch
          id="shop-enabled"
          checked={shop.settings.enabled}
          disabled={pending}
          onCheckedChange={(enabled) =>
            run(() => saveShopSettings(guildId, { enabled }), onShop, enabled ? "The shop is open." : "The shop is closed.")
          }
        />
      </SettingRow>
      <SettingRow label="Resale price (%)" htmlFor="shop-resale" hint="Refund when selling, 0–100">
        <Input id="shop-resale" type="number" min={0} max={100} value={resale} onChange={(event) => setResale(event.target.value)} />
      </SettingRow>
      <SettingRow label="Largest boost (percent)" htmlFor="shop-boost" hint="150 = ×1.5, 100–1000">
        <Input id="shop-boost" type="number" min={100} max={1000} value={boost} onChange={(event) => setBoost(event.target.value)} />
      </SettingRow>
      <div className="flex items-center gap-3 px-5 py-4">
        <Button
          disabled={!dirty || !valid || pending}
          onClick={() =>
            run(() => saveShopSettings(guildId, { resalePercent: resaleValue, boostMaxPercent: boostValue }), onShop, "Settings saved.")
          }
        >
          <SwapLabel active={pending} idle="Save settings" busy="Saving…" />
        </Button>
        <Notice notice={notice} />
      </div>
    </SettingGroup>
  );
}

export function ShopView({
  guildId,
  shop: initial,
  sales,
  holders,
}: Readonly<{ guildId: string; shop: Shop; sales: ShopSales; holders: ShopMemberHit[] }>) {
  const [shop, setShop] = useState(initial);
  const [editing, setEditing] = useState<ShopItem | null>(null);
  const [dialog, setDialog] = useState(false);
  const unit = shop.currencyName.toLowerCase();
  const visible = shop.items.filter((item) => item.active).length;

  return (
    <>
      <StatTiles
        tiles={[
          {
            icon: ShoppingBag,
            tint: "violet",
            label: "Items in the shop",
            value: <CountUp value={visible} />,
            note: `${shop.items.length - visible} hidden`,
          },
          {
            icon: Wallet,
            tint: "amber",
            label: "Revenue, 30 days",
            value: <CountUp value={sales.revenue} />,
            note: `${number(sales.orders)} orders`,
          },
          {
            icon: Package,
            tint: "blue",
            label: "Units sold, 30 days",
            value: <CountUp value={sales.units} />,
            note: `${number(sales.refunds)} refunded`,
          },
        ]}
      />
      {!shop.settings.enabled ? (
        <Status tint="rose" dot className="self-start">
          Shop closed: no purchases
        </Status>
      ) : null}
      <Tabs defaultValue="catalogue" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="catalogue">
            <ShoppingBag size={14} /> Catalogue
          </TabsTrigger>
          <TabsTrigger value="sales">
            <History size={14} /> Sales
          </TabsTrigger>
          <TabsTrigger value="members">
            <Users size={14} /> Members
          </TabsTrigger>
          <TabsTrigger value="settings">
            <Cog size={14} /> Settings
          </TabsTrigger>
        </TabsList>
        <TabsContent value="catalogue" className="flex flex-col gap-4">
          <Section
            icon={ShoppingBag}
            tint="violet"
            title="Catalogue"
            hint={`${shop.items.length} items`}
            action={
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setDialog(true);
                }}
              >
                <Plus size={14} /> New item
              </Button>
            }
          >
            {shop.items.length === 0 ? (
              <Empty icon={ShoppingBag} tint="violet" title="The shop is empty" hint="Add the first item." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {shop.items.map((item) => (
                  <ItemCard
                    key={item.id}
                    guildId={guildId}
                    item={item}
                    shop={shop}
                    onShop={setShop}
                    onEdit={(entry) => {
                      setEditing(entry);
                      setDialog(true);
                    }}
                  />
                ))}
              </div>
            )}
          </Section>
          <Categories guildId={guildId} shop={shop} onShop={setShop} />
        </TabsContent>
        <TabsContent value="sales">
          <ShopSalesPanel guildId={guildId} initial={sales} unit={unit} />
        </TabsContent>
        <TabsContent value="members">
          <ShopPlayers guildId={guildId} shop={shop} holders={holders} />
        </TabsContent>
        <TabsContent value="settings">
          <Settings guildId={guildId} shop={shop} onShop={setShop} />
        </TabsContent>
      </Tabs>
      <ShopItemDialog guildId={guildId} shop={shop} item={editing} open={dialog} onOpenChange={setDialog} onSaved={setShop} />
    </>
  );
}
