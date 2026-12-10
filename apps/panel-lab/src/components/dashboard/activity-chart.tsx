"use client";

import { useRouter, usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TREND_PERIODS, type ActivityTrend, type TrendPeriod } from "@/lib/panel-db/activity-trend/activity-trend-schema";

const CONFIG = {
  messages: { label: "Messages", color: "var(--chart-1)" },
  voiceMinutes: { label: "Voice minutes", color: "var(--chart-2)" },
} satisfies ChartConfig;

type Metric = keyof typeof CONFIG;

const PERIOD_LABEL: Record<TrendPeriod, string> = { 1: "24 h", 7: "7 days", 30: "30 days" };
const PERIOD_TITLE: Record<TrendPeriod, string> = { 1: "the last 24 hours", 7: "the last 7 days", 30: "the last 30 days" };

const tick = (days: TrendPeriod, at: string) =>
  new Date(at).toLocaleString("en-US", days === 1 ? { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });

const full = (days: TrendPeriod, at: string) =>
  new Date(at).toLocaleString("en-US", days === 1 ? { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" } : { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) +
  (days === 1 ? " UTC" : "");

/** Courbe d'activité ; la période vit dans l'URL (`?range=`) pour que le serveur charge la bonne. */
export function ActivityChart({ trend }: Readonly<{ trend: ActivityTrend }>) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [metric, setMetric] = useState<Metric>("messages");
  const days = trend.days;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Activity</CardTitle>
        <CardDescription>
          {CONFIG[metric].label} over {PERIOD_TITLE[days]}, in UTC.
        </CardDescription>
        <CardAction className="flex flex-wrap items-center justify-end gap-2">
          <Tabs value={metric} onValueChange={(value) => setMetric(value as Metric)}>
            <TabsList>
              <TabsTrigger value="messages">Messages</TabsTrigger>
              <TabsTrigger value="voiceMinutes">Voice</TabsTrigger>
            </TabsList>
          </Tabs>
          <ToggleGroup
            type="single"
            variant="outline"
            value={String(days)}
            aria-label="Period"
            onValueChange={(value) => {
              if (value) {
                startTransition(() => router.replace(`${pathname}?range=${value}`, { scroll: false }));
              }
            }}
          >
            {TREND_PERIODS.map((period) => (
              <ToggleGroupItem key={period} value={String(period)} className="px-3">
                {PERIOD_LABEL[period]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className={pending ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <ChartContainer config={CONFIG} className="aspect-auto h-72 w-full">
          <AreaChart data={trend.buckets as ActivityTrend["buckets"][number][]} margin={{ left: 0, right: 12, top: 8 }}>
            <defs>
              <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={`var(--color-${metric})`} stopOpacity={0.5} />
                <stop offset="95%" stopColor={`var(--color-${metric})`} stopOpacity={0.05} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="at" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={(value: string) => tick(days, value)} />
            <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={false} />
            <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" labelFormatter={(label) => full(days, String(label))} />} />
            <Area dataKey={metric} type="monotone" stroke={`var(--color-${metric})`} strokeWidth={2} fill="url(#fill)" isAnimationActive={false} />
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
