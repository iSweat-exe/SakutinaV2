"use client";

import { useState } from "react";
import { loadSales } from "@/app/servers/[guildId]/shop/actions";
import { ChartBar, Package, Star } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { dayShort, number } from "@/lib/format";
import type { ShopSales } from "@/lib/panel-db/shop/shop-schema";
import { when } from "./shop-helpers";

const PERIODS = [7, 30, 90] as const;

export function ShopSalesPanel({ guildId, initial, unit }: Readonly<{ guildId: string; initial: ShopSales; unit: string }>) {
  const [sales, setSales] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const peak = Math.max(1, ...sales.daily.map((day) => day.revenue));

  async function pick(days: number) {
    setLoading(true);
    setError(null);
    const result = await loadSales(guildId, days);
    setLoading(false);

    if (result.ok) setSales(result.data);
    else setError(result.message);
  }

  return (
    <div className="flex flex-col gap-4">
      <Section
        icon={ChartBar}
        tint="amber"
        title="Revenue per day"
        hint={`${number(sales.revenue)} ${unit} · ${number(sales.orders)} orders · ${sales.days} days`}
      >
        <div className="flex flex-col gap-4">
          <ToggleGroup
            type="single"
            variant="outline"
            value={String(sales.days)}
            disabled={loading}
            onValueChange={(value) => value && pick(Number(value))}
            className="justify-start"
          >
            {PERIODS.map((days) => (
              <ToggleGroupItem key={days} value={String(days)}>
                {days} days
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <div role="img" aria-label="Revenue per day" className="flex h-32 items-end gap-px">
            {sales.daily.map((day) => (
              <div
                key={day.day}
                title={`${dayShort(day.day)}: ${number(day.revenue)} ${unit}, ${day.orders} orders`}
                className="min-w-0 flex-1 rounded-t-sm bg-tint-amber"
                style={{ height: `${Math.max(2, (day.revenue / peak) * 100)}%` }}
              />
            ))}
          </div>
        </div>
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section icon={Star} tint="violet" title="Best sellers" flush>
          {sales.top.length === 0 ? (
            <Empty icon={Star} tint="violet" title="No sale in this period" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Units</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sales.top.map((entry) => (
                  <TableRow key={entry.itemId}>
                    <TableCell>{entry.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{number(entry.units)}</TableCell>
                    <TableCell className="text-right tabular-nums">{number(entry.revenue)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
        <Section icon={Package} tint="blue" title="Recent orders" flush>
          {sales.recent.length === 0 ? (
            <Empty icon={Package} tint="blue" title="No order yet" />
          ) : (
            <Table>
              <TableBody>
                {sales.recent.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      {order.name ?? `Member …${order.memberId.slice(-4)}`}
                      <span className="block text-xs text-muted-foreground">{when(order.createdAt)}</span>
                    </TableCell>
                    <TableCell>
                      {order.quantity} × {order.itemName} {order.refunded ? <Status tint="amber">Refunded</Status> : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{number(order.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      </div>
    </div>
  );
}
