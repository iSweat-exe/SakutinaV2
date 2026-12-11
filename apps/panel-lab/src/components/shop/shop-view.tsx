"use client";

import { useState } from "react";
import { changeItemState, saveShopCategory, saveShopSettings } from "@/app/servers/[guildId]/shop/actions";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { number } from "@/lib/format";
import { SHOP_LIMITS, type Shop, type ShopItem, type ShopMemberHit, type ShopSales } from "@/lib/panel-db/shop/shop-schema";
import { KIND_LABELS, effectSummary, itemLabel, useShopAction } from "./shop-helpers";
import { ShopItemDialog } from "./shop-item-dialog";
import { ShopPlayers } from "./shop-players";
import { ShopSalesPanel } from "./shop-sales";

function Notice({ notice }: Readonly<{ notice: { tone: "ok" | "error"; text: string } | null }>) {
  return (
    <span role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
      {notice?.text ?? ""}
    </span>
  );
}

function ItemRow({ guildId, item, shop, onShop, onEdit }: Readonly<{ guildId: string; item: ShopItem; shop: Shop; onShop: (shop: Shop) => void; onEdit: (item: ShopItem) => void }>) {
  const { pending, notice, run } = useShopAction();
  const category = shop.categories.find((entry) => entry.id === item.categoryId)?.name;

  return (
    <TableRow>
      <TableCell>
        <div className="flex flex-col">
          <span className="font-medium">{itemLabel(item)}</span>
          <span className="text-xs text-muted-foreground">{effectSummary(item.effect)}</span>
          {notice?.tone === "error" ? <span className="text-xs text-danger">{notice.text}</span> : null}
        </div>
      </TableCell>
      <TableCell>
        <Badge variant="outline">{KIND_LABELS[item.kind]}</Badge>
      </TableCell>
      <TableCell className="text-muted-foreground">{category ?? "None"}</TableCell>
      <TableCell className="tabular-nums">{number(item.price)}</TableCell>
      <TableCell className="tabular-nums text-muted-foreground">{item.stock === null ? "Unlimited" : number(item.stock)}</TableCell>
      <TableCell className="tabular-nums">{number(item.unitsSold)}</TableCell>
      <TableCell>
        <Switch aria-label={`${item.name} shown in the shop`} checked={item.active} disabled={pending} onCheckedChange={(active) => run(() => changeItemState(guildId, item.id, { active }), onShop, active ? "Shown." : "Hidden.")} />
      </TableCell>
      <TableCell className="text-right">
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => onEdit(item)}>
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Archive ${item.name}? Members who own it keep it, but it leaves the shop for good.`)) {
                run(() => changeItemState(guildId, item.id, { archive: true }), onShop, "Archived.");
              }
            }}
          >
            Archive
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

function Categories({ guildId, shop, onShop }: Readonly<{ guildId: string; shop: Shop; onShop: (shop: Shop) => void }>) {
  const { pending, notice, run } = useShopAction();
  const [name, setName] = useState("");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Categories</CardTitle>
        <CardDescription>Deleting a category keeps its items, now without a category.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul className="flex flex-wrap gap-2">
          {shop.categories.length === 0 ? <li className="text-sm text-muted-foreground">No category yet.</li> : null}
          {shop.categories.map((category) => (
            <li key={category.id} className="flex items-center gap-1 rounded-md border py-1 pr-1 pl-3 text-sm">
              {category.name} <span className="text-muted-foreground">({category.items})</span>
              <Button size="sm" variant="ghost" disabled={pending} aria-label={`Delete ${category.name}`} onClick={() => run(() => saveShopCategory(guildId, { id: category.id, remove: true }), onShop, "Category deleted.")}>
                Delete
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) run(() => saveShopCategory(guildId, { name }), (next) => { onShop(next); setName(""); }, "Category added.");
          }}
        >
          <Input aria-label="New category name" placeholder="New category" maxLength={SHOP_LIMITS.categoryMax} value={name} onChange={(event) => setName(event.target.value)} />
          <Button type="submit" disabled={pending || !name.trim()}>
            Add
          </Button>
        </form>
        <Notice notice={notice} />
      </CardContent>
    </Card>
  );
}

function Settings({ guildId, shop, onShop }: Readonly<{ guildId: string; shop: Shop; onShop: (shop: Shop) => void }>) {
  const { pending, notice, run } = useShopAction();
  const [resale, setResale] = useState(String(shop.settings.resalePercent));
  const [boost, setBoost] = useState(String(shop.settings.boostMaxPercent));
  const resaleValue = Number(resale);
  const boostValue = Number(boost);
  const valid = Number.isInteger(resaleValue) && resaleValue >= 0 && resaleValue <= 100 && Number.isInteger(boostValue) && boostValue >= 100 && boostValue <= 1000;
  const dirty = resaleValue !== shop.settings.resalePercent || boostValue !== shop.settings.boostMaxPercent;

  return (
    <SettingGroup title="Shop settings" description="Apply within seconds and are logged under your name.">
      <SettingRow label="Shop open" htmlFor="shop-enabled" hint="Off: /shop refuses purchases; members keep what they own.">
        <Switch id="shop-enabled" checked={shop.settings.enabled} disabled={pending} onCheckedChange={(enabled) => run(() => saveShopSettings(guildId, { enabled }), onShop, enabled ? "The shop is open." : "The shop is closed.")} />
      </SettingRow>
      <SettingRow label="Resale price (%)" htmlFor="shop-resale" hint="What a member gets back when selling an item that can be sold. From 0 to 100.">
        <Input id="shop-resale" type="number" min={0} max={100} value={resale} onChange={(event) => setResale(event.target.value)} />
      </SettingRow>
      <SettingRow label="Largest boost (percent)" htmlFor="shop-boost" hint="No boost item can multiply more than this. 150 means ×1.5; from 100 to 1000.">
        <Input id="shop-boost" type="number" min={100} max={1000} value={boost} onChange={(event) => setBoost(event.target.value)} />
      </SettingRow>
      <div className="flex items-center gap-3 px-5 py-4">
        <Button disabled={!dirty || !valid || pending} onClick={() => run(() => saveShopSettings(guildId, { resalePercent: resaleValue, boostMaxPercent: boostValue }), onShop, "Settings saved.")}>
          {pending ? "Saving…" : "Save settings"}
        </Button>
        <Notice notice={notice} />
      </div>
    </SettingGroup>
  );
}

export function ShopView({ guildId, shop: initial, sales, holders }: Readonly<{ guildId: string; shop: Shop; sales: ShopSales; holders: ShopMemberHit[] }>) {
  const [shop, setShop] = useState(initial);
  const [editing, setEditing] = useState<ShopItem | null>(null);
  const [dialog, setDialog] = useState(false);
  const unit = shop.currencyName.toLowerCase();
  const visible = shop.items.filter((item) => item.active).length;

  return (
    <>
      <StatStrip
        stats={[
          { label: "Items in the shop", value: visible, note: `${shop.items.length - visible} hidden` },
          { label: "Revenue, 30 days", value: sales.revenue, note: `${number(sales.orders)} orders, in ${unit}` },
          { label: "Units sold, 30 days", value: sales.units, note: `${number(sales.refunds)} refunded` },
        ]}
      />
      {!shop.settings.enabled ? <p className="text-sm text-danger">The shop is closed: members cannot buy.</p> : null}
      <Tabs defaultValue="catalogue" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="catalogue">Catalogue</TabsTrigger>
          <TabsTrigger value="sales">Sales</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <TabsContent value="catalogue" className="flex flex-col gap-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div className="flex flex-col gap-1.5">
                <CardTitle>Catalogue</CardTitle>
                <CardDescription>Roles, boosts, objects and consumables members buy with /shop.</CardDescription>
              </div>
              <Button
                onClick={() => {
                  setEditing(null);
                  setDialog(true);
                }}
              >
                New item
              </Button>
            </CardHeader>
            <CardContent>
              {shop.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">The shop is empty. Add the first item.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Price</TableHead>
                      <TableHead>Stock</TableHead>
                      <TableHead>Sold</TableHead>
                      <TableHead>Shown</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shop.items.map((item) => (
                      <ItemRow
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
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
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
