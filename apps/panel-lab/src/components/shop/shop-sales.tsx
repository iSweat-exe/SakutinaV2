"use client";

import { useState } from "react";
import { loadSales } from "@/app/servers/[guildId]/shop/actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
      <Card>
        <CardHeader>
          <CardTitle>Revenue per day</CardTitle>
          <CardDescription>
            {number(sales.revenue)} {unit} from {number(sales.orders)} orders over {sales.days} days (UTC days).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ToggleGroup type="single" variant="outline" value={String(sales.days)} disabled={loading} onValueChange={(value) => value && pick(Number(value))} className="justify-start">
            {PERIODS.map((days) => (
              <ToggleGroupItem key={days} value={String(days)}>
                {days} days
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <div role="img" aria-label="Revenue per day" className="flex h-32 items-end gap-px">
            {sales.daily.map((day) => (
              <div key={day.day} title={`${dayShort(day.day)}: ${number(day.revenue)} ${unit}, ${day.orders} orders`} className="min-w-0 flex-1 rounded-t-sm bg-chart-1" style={{ height: `${Math.max(2, (day.revenue / peak) * 100)}%` }} />
            ))}
          </div>
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Best sellers</CardTitle>
          </CardHeader>
          <CardContent>
            {sales.top.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sale in this period.</p>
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
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recent orders</CardTitle>
          </CardHeader>
          <CardContent>
            {sales.recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">No order yet.</p>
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
                        {order.quantity} × {order.itemName} {order.refunded ? <Badge variant="outline">Refunded</Badge> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{number(order.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
