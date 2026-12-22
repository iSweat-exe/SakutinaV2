"use client";

import { useState } from "react";
import { loadSales } from "@/app/servers/[guildId]/shop/actions";
import { when } from "@/components/shop/shop-helpers";
import { dayShort, dayTitle, number } from "@/lib/format";
import type { ShopItem, ShopSales } from "@/lib/panel-db/shop/shop-schema";
import { EmptyState, Segmented, Tag, Tile, useToast } from "@/v2";
import { KIND_ICON } from "./kind-icon";

const PERIODS = ["7", "30", "90"] as const;

/** Revenue per day, best sellers and the latest orders over a period of 7, 30 or 90 days. */
export function ShopSalesView({
  guildId,
  initial,
  unit,
  items,
}: Readonly<{ guildId: string; initial: ShopSales; unit: string; items: readonly ShopItem[] }>) {
  const toast = useToast();
  const [sales, setSales] = useState(initial);
  const [loading, setLoading] = useState(false);

  async function pick(days: number) {
    setLoading(true);
    const result = await loadSales(guildId, days);
    setLoading(false);
    if (result.ok) setSales(result.data);
    else toast.bad(result.message, { key: "shop-sales" });
  }

  const peak = Math.max(1, ...sales.daily.map((day) => day.revenue));
  const first = sales.daily[0];

  return (
    <>
      <section aria-label="Revenue per day">
        <div className="sh">
          <div>
            <h2 className="t">Revenue per day</h2>
            <p>
              {number(sales.revenue)} {unit} · {number(sales.orders)} orders · {sales.days} days
            </p>
          </div>
          <div className="shper">
            <Segmented
              label="Period"
              value={String(sales.days) as (typeof PERIODS)[number]}
              onChange={(value) => !loading && pick(Number(value))}
              options={PERIODS.map((value) => ({ value, label: `${value} days` }))}
            />
          </div>
        </div>
        <div style={{ opacity: loading ? 0.6 : 1, transition: "opacity .2s" }}>
          <div className="shb" role="img" aria-label={`Revenue in ${unit} per day, last ${sales.days} days, UTC`}>
            {sales.daily.map((day) => (
              <span
                key={day.day}
                className={day.revenue === 0 ? "z" : undefined}
                style={{ height: `${(day.revenue / peak) * 100}%` }}
                data-v={`${dayShort(day.day)} · ${number(day.revenue)}`}
              />
            ))}
          </div>
          <div className="shx">
            <span>{first ? dayTitle(first.day) : ""}</span>
            <span>Today</span>
          </div>
        </div>
      </section>
      <div className="cols2 sub2">
        <section className="col colA" aria-label="Best sellers">
          <div className="sh">
            <div>
              <h2 className="t">Best sellers</h2>
              <p>Revenue over the last {sales.days} days.</p>
            </div>
          </div>
          {sales.top.length === 0 ? (
            <EmptyState icon="star" title="No sale in this period" />
          ) : (
            <>
              <div className="tbl hd">
                <span className="grow">Item</span>
                <span className="mono">Units</span>
                <span className="mono">Revenue</span>
              </div>
              {sales.top.map((entry) => (
                <div className="tbl" key={entry.itemId}>
                  <Tile icon={KIND_ICON[items.find((item) => item.id === entry.itemId)?.kind ?? "object"]} />
                  <span className="grow">
                    <b>{entry.name}</b>
                  </span>
                  <span className="mono">{number(entry.units)}</span>
                  <span className="mono">{number(entry.revenue)}</span>
                </div>
              ))}
            </>
          )}
        </section>
        <section className="col colB" aria-label="Recent orders">
          <div className="sh">
            <div>
              <h2 className="t">Recent orders</h2>
              <p>Latest purchases.</p>
            </div>
          </div>
          {sales.recent.length === 0 ? (
            <EmptyState icon="bag" title="No order yet" />
          ) : (
            sales.recent.map((order) => (
              <div className="tbl" key={order.id}>
                <span className="pfp">{(order.name ?? "Member").slice(0, 2).toUpperCase()}</span>
                <span className="grow">
                  <b>{order.name ?? `Member …${order.memberId.slice(-4)}`}</b>
                  <small>{when(order.createdAt)}</small>
                </span>
                <span className="shwhat">
                  {order.quantity} × {order.itemName} {order.refunded && <Tag tone="warn">Refunded</Tag>}
                </span>
                <span className="mono">{number(order.total)}</span>
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}
