"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { compactAxis, dayShort, dayTitle } from "@/lib/format";
import type { Economy } from "@/lib/panel-db/economy/economy-schema";
import { useReducedMotion } from "@/lib/use-reduced-motion";

/** Les pièces en circulation à la fin de chaque jour : une ligne droite entre des points réels, rien de lissé. */
export function CirculationChart({ circulation, unit }: Readonly<{ circulation: Economy["circulation"]; unit: string }>) {
  const reduced = useReducedMotion();
  const config = { coins: { label: unit, color: "var(--chart-1)" } } satisfies ChartConfig;
  const last = circulation.length - 1;
  const data = circulation.map((point, index) => ({
    day: point.day,
    label: index === last ? "Today" : dayShort(point.day),
    coins: point.coins,
  }));

  return (
    <ChartContainer config={config} className="aspect-auto h-56 w-full">
      <LineChart data={data} margin={{ left: 0, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={48}
          tickFormatter={(value: number) => compactAxis(value)}
          domain={["auto", "auto"]}
        />
        <ChartTooltip
          cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
          content={
            <ChartTooltipContent
              indicator="dot"
              labelFormatter={(_, items) => {
                const day = items?.[0]?.payload?.day as string | undefined;
                return day ? dayTitle(day) : "";
              }}
            />
          }
        />
        <Line
          dataKey="coins"
          type="linear"
          stroke="var(--color-coins)"
          strokeWidth={2}
          dot={{ r: 3, fill: "var(--color-coins)", strokeWidth: 0 }}
          activeDot={{ r: 4 }}
          isAnimationActive={!reduced}
          animationDuration={750}
          animationEasing="ease-out"
        />
      </LineChart>
    </ChartContainer>
  );
}
