"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { number, short } from "@/lib/format";
import type { Shop, ShopMemberHit, ShopSales } from "@/lib/panel-db/shop/shop-schema";
import { ShopCatalogue } from "./shop-catalogue";
import { ShopPlayers } from "./shop-players";
import { ShopSalesView } from "./shop-sales";
import { ShopSettingsView } from "./shop-settings";

const TABS = [
  { value: "catalogue", label: "Catalogue" },
  { value: "sales", label: "Sales" },
  { value: "players", label: "Players" },
  { value: "settings", label: "Settings" },
] as const;

type Tab = (typeof TABS)[number]["value"];

/** The shop page: four sections behind one switcher, all sharing the shop the last action returned. */
export function ShopView({ guildId, shop: initial, sales, holders }: Readonly<{ guildId: string; shop: Shop; sales: ShopSales; holders: ShopMemberHit[] }>) {
  const [shop, setShop] = useState(initial);
  const [tab, setTab] = useState<Tab>("catalogue");
  const unit = shop.currencyName.toLowerCase();
  const selling = shop.items.filter((item) => item.active && (item.stock === null || item.stock > 0)).length;

  return (
    <>
      <StatGrid>
        <StatCard
          label="Shop"
          value={shop.settings.enabled ? "Open" : "Closed"}
          sub={shop.settings.enabled ? "Members can buy with /shop" : "Members get a message instead of the catalogue"}
        />
        <StatCard label="On sale" value={`${number(selling)} of ${number(shop.items.length)}`} sub="Active items with stock left" />
        <StatCard label={`Revenue, ${sales.days} days`} value={short(sales.revenue)} sub={`${number(sales.orders)} orders · ${unit} go to the server reserve`} />
      </StatGrid>

      <Segmented label="Shop section" options={TABS} value={tab} onChange={setTab} />

      {tab === "catalogue" ? <ShopCatalogue guildId={guildId} shop={shop} onShop={setShop} /> : null}
      {tab === "sales" ? <ShopSalesView guildId={guildId} unit={unit} initial={sales} /> : null}
      {tab === "players" ? <ShopPlayers guildId={guildId} shop={shop} holders={holders} /> : null}
      {tab === "settings" ? <ShopSettingsView guildId={guildId} shop={shop} onShop={setShop} /> : null}
    </>
  );
}
