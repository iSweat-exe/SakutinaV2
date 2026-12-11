"use client";

import { useRouter, usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { TREND_PERIODS, type ActivityTrend, type TrendPeriod } from "@/lib/panel-db/activity-trend/activity-trend-schema";

const CONFIG = {
  messages: { label: "Messages", color: "var(--chart-1)" },
  voiceMinutes: { label: "Voice minutes", color: "var(--chart-2)" },
} satisfies ChartConfig;

type Metric = keyof typeof CONFIG;

const PERIOD_LABEL: Record<TrendPeriod, string> = { 1: "24 h", 7: "7 days", 30: "30 days" };
const PERIOD_TITLE: Record<TrendPeriod, string> = { 1: "the last 24 hours", 7: "the last 7 days", 30: "the last 30 days" };

const tick = (days: TrendPeriod, at: string) =>
  new Date(at).toLocaleString(
    "en-US",
    days === 1
      ? { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }
      : { month: "short", day: "numeric", timeZone: "UTC" },
  );

const full = (days: TrendPeriod, at: string) =>
  new Date(at).toLocaleString(
    "en-US",
    days === 1
      ? { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }
      : { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" },
  ) + (days === 1 ? " UTC" : "");

/** Courbe d'activité ; la période vit dans l'URL (`?range=`) pour que le serveur charge la bonne. */
export function ActivityChart({ trend }: Readonly<{ trend: ActivityTrend }>) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [metric, setMetric] = useState<Metric>("messages");
  const days = trend.days;
  const reduced = useReducedMotion();

  return (
    <Card>
      <CardHeader className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Activity</CardTitle>
          <CardDescription>
            {CONFIG[metric].label} per {days === 1 ? "hour" : "day"}, {PERIOD_TITLE[days]} (UTC).
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
        </div>
      </CardHeader>
      <CardContent className={pending ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <ChartContainer config={CONFIG} className="aspect-auto h-56 w-full">
          <BarChart
            data={trend.buckets as ActivityTrend["buckets"][number][]}
            margin={{ left: 0, right: 4, top: 8 }}
            barCategoryGap={days === 30 ? "18%" : "28%"}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="at"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
              tickFormatter={(value: string) => tick(days, value)}
            />
            <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={false} />
            <ChartTooltip
              cursor={{ fill: "var(--muted)", fillOpacity: 0.7, stroke: "none", strokeWidth: 0 }}
              content={<ChartTooltipContent indicator="dot" labelFormatter={(label) => full(days, String(label))} />}
            />
            <Bar
              key={`${metric}-${days}`}
              dataKey={metric}
              fill={`var(--color-${metric})`}
              radius={[2, 2, 0, 0]}
              isAnimationActive={!reduced}
              animationBegin={80}
              animationDuration={750}
              animationEasing="ease-out"
            />
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
