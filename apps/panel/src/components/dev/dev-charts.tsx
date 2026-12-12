"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { dayTitle } from "@/lib/format";
import { useReducedMotion } from "@/lib/use-reduced-motion";

type Row = Readonly<Record<string, string | number | null>>;
export type Series = Readonly<{ key: string; label: string; color: string }>;

const dayTick = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Daily bars, one or several series stacked. `rows` carry a `day` (YYYY-MM-DD) and one number per series. */
export function DayBars({
  rows,
  series,
  height = 200,
}: Readonly<{ rows: ReadonlyArray<Row>; series: ReadonlyArray<Series>; height?: number }>) {
  const reduced = useReducedMotion();
  const config: ChartConfig = Object.fromEntries(series.map((item) => [item.key, { label: item.label, color: item.color }]));

  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <BarChart data={rows as Row[]} margin={{ left: 0, right: 4, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} tickFormatter={dayTick} />
        <YAxis tickLine={false} axisLine={false} width={40} allowDecimals={false} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)", fillOpacity: 0.7, stroke: "none", strokeWidth: 0 }}
          content={<ChartTooltipContent indicator="dot" labelFormatter={(label) => dayTitle(String(label))} />}
        />
        {series.map((item, index) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            stackId="a"
            fill={`var(--color-${item.key})`}
            radius={index === series.length - 1 ? [2, 2, 0, 0] : 0}
            isAnimationActive={!reduced}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}

/**
 * A daily curve. `domain` fixes the vertical range (a percentage chart runs 0 to 100); `limit` draws a horizontal line,
 * such as the database ceiling.
 */
export function DayArea({
  rows,
  series,
  height = 220,
  domain,
  limit,
  unit,
}: Readonly<{
  rows: ReadonlyArray<Row>;
  series: ReadonlyArray<Series>;
  height?: number;
  domain?: readonly [number, number];
  limit?: Readonly<{ value: number; label: string }>;
  /** Appended to axis and tooltip values ("%", " MB"). A string, not a function: this is a client component. */
  unit?: string;
}>) {
  const reduced = useReducedMotion();
  const config: ChartConfig = Object.fromEntries(series.map((item) => [item.key, { label: item.label, color: item.color }]));
  const format = unit === undefined ? undefined : (value: number) => `${value}${unit}`;

  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <AreaChart data={rows as Row[]} margin={{ left: 0, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} tickFormatter={dayTick} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={48}
          domain={domain ? [domain[0], domain[1]] : [0, "auto"]}
          tickFormatter={format}
          allowDecimals={false}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              indicator="dot"
              labelFormatter={(label) => dayTitle(String(label))}
              formatter={format ? (value, name) => `${config[String(name)]?.label ?? name}: ${format(Number(value))}` : undefined}
            />
          }
        />
        {limit ? (
          <ReferenceLine
            y={limit.value}
            stroke="var(--destructive)"
            strokeDasharray="4 4"
            ifOverflow="extendDomain"
            label={{ value: limit.label, position: "insideTopRight", fontSize: 11 }}
          />
        ) : null}
        {series.map((item) => (
          <Area
            key={item.key}
            dataKey={item.key}
            type="monotone"
            stroke={`var(--color-${item.key})`}
            fill={`var(--color-${item.key})`}
            fillOpacity={0.15}
            strokeWidth={2}
            connectNulls
            isAnimationActive={!reduced}
          />
        ))}
      </AreaChart>
    </ChartContainer>
  );
}
