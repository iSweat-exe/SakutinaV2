"use client";

import { useState } from "react";
import { loadSales } from "@/app/servers/[guildId]/manage/shop/actions";
import { Card, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Segmented } from "@/components/ui/segmented";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { dayShort, dayTitle, number, short } from "@/lib/format";
import type { ShopSales } from "@/lib/panel-db/shop/shop-schema";
import { NoticeLine, useShopAction } from "./shop-ui";

const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
] as const;

/** Revenue per UTC day as plain bars with the figures readable underneath (no hover needed). */
function DailyBars({ sales, unit }: Readonly<{ sales: ShopSales; unit: string }>) {
  const peak = Math.max(1, ...sales.daily.map((day) => day.revenue));
  const labelled = sales.daily.length <= 14;

  return (
    <figure className="m-0 flex flex-col gap-2" aria-label={`Revenue per day in ${unit}`}>
      <div className="flex h-36 items-end gap-[3px]" role="img" aria-label={`${number(sales.revenue)} ${unit} over ${sales.days} days; best day ${number(peak === 1 ? 0 : peak)}`}>
        {sales.daily.map((day) => (
          <div key={day.day} title={`${dayTitle(day.day)}: ${number(day.revenue)} ${unit}, ${number(day.orders)} orders`} className="flex h-full min-w-0 flex-1 items-end">
            <div className="w-full rounded-t-[3px] bg-accent" style={{ height: `${day.revenue === 0 ? 2 : Math.max(4, (day.revenue / peak) * 100)}%`, opacity: day.revenue === 0 ? 0.25 : 1 }} />
          </div>
        ))}
      </div>
      {labelled ? (
        <div className="flex gap-[3px] text-[11px] text-muted" aria-hidden="true">
          {sales.daily.map((day) => (
            <span key={day.day} className="min-w-0 flex-1 text-center">
              {dayShort(day.day)}
            </span>
          ))}
        </div>
      ) : (
        <figcaption className="text-[12px] text-muted">
          {dayTitle(sales.daily[0]!.day)} to {dayTitle(sales.daily[sales.daily.length - 1]!.day)} (UTC). Hover a bar for its day.
        </figcaption>
      )}
    </figure>
  );
}

/** What the shop sold over the last 7, 30 or 90 days. Refunded purchases are not counted as revenue. */
export function ShopSalesView({ guildId, unit, initial }: Readonly<{ guildId: string; unit: string; initial: ShopSales }>) {
  const [sales, setSales] = useState(initial);
  const { pending, notice, run } = useShopAction();

  return (
    <>
      <Card labelledBy="h-sales" className="gap-4 px-5 pt-[18px] pb-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle id="h-sales">Sales</CardTitle>
          <Segmented
            label="Period"
            options={PERIODS}
            value={String(sales.days) as (typeof PERIODS)[number]["value"]}
            onChange={(next) => !pending && run(() => loadSales(guildId, Number(next)), setSales, `Showing the last ${next} days.`)}
          />
        </div>
        <StatGrid min={180}>
          <StatCard label="Revenue" value={short(sales.revenue)} sub={`${unit}, to the server reserve`} />
          <StatCard label="Orders" value={number(sales.orders)} sub={`${number(sales.units)} units`} />
          <StatCard label="Refunded" value={number(sales.refunds)} sub="Purchases given back (not counted)" />
        </StatGrid>
        <DailyBars sales={sales} unit={unit} />
        <NoticeLine notice={notice} />
      </Card>

      <div className="flex flex-wrap items-start gap-4">
        <Card labelledBy="h-top" className="min-w-[300px] flex-[1_1_320px] gap-3 px-5 py-[18px]">
          <CardTitle id="h-top" size={19}>
            Best sellers
          </CardTitle>
          {sales.top.length === 0 ? (
            <p className="m-0 text-sm text-muted">Nothing sold in this period.</p>
          ) : (
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {sales.top.map((entry, index) => (
                <li key={entry.itemId} className="flex items-baseline gap-3 border-t border-divider pt-2 first:border-0 first:pt-0">
                  <span className="w-5 text-[12.5px] text-muted">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{entry.name}</span>
                  <span className="text-[12.5px] text-muted">{number(entry.units)} sold</span>
                  <span className="w-24 text-right font-semibold">{number(entry.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card labelledBy="h-recent" className="min-w-[320px] flex-[2_1_480px] gap-3 px-5 py-[18px]">
          <CardTitle id="h-recent" size={19}>
            Latest purchases
          </CardTitle>
          {sales.recent.length === 0 ? (
            <p className="m-0 text-sm text-muted">No purchase yet.</p>
          ) : (
            <DataTable head={["Member", "Item", "Quantity", `Paid (${unit})`, "When"]} minWidth={520} cellPadding={8}>
              {sales.recent.map((purchase) => (
                <tr key={purchase.id}>
                  <td>{purchase.name ?? `Member …${purchase.memberId.slice(-4)}`}</td>
                  <td>
                    {purchase.itemName}
                    {purchase.refunded ? <span className="ml-2 text-[12px] text-muted">(refunded)</span> : null}
                  </td>
                  <td>{number(purchase.quantity)}</td>
                  <td>{number(purchase.total)}</td>
                  <td>{new Date(purchase.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>
      </div>
    </>
  );
}
