"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PERIODS, type Candle, type Period } from "@/lib/panel-db/market/market-schema";

const W = 800;
const H = 300;
const PAD = { top: 12, right: 52, bottom: 20, left: 4 };

/** Candlesticks in plain SVG: no chart library, one colour pair for up and down (also told apart by the filled body). */
export function CandleChart({ title, candles }: Readonly<{ title: string; candles: Readonly<Record<Period, ReadonlyArray<Candle>>> }>) {
  const [period, setPeriod] = useState<Period>("1H");
  const data = candles[period];
  const low = Math.min(...data.map((candle) => candle.l));
  const high = Math.max(...data.map((candle) => candle.h));
  const span = Math.max(1, high - low);
  const x0 = PAD.left;
  const x1 = W - PAD.right;
  const step = (x1 - x0) / Math.max(1, data.length);
  const y = (value: number) => PAD.top + (1 - (value - low) / span) * (H - PAD.top - PAD.bottom);
  const last = data[data.length - 1];
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => low + span * fraction);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle>{title}</CardTitle>
          <CardDescription>{last ? `Last price ${(last.c / 100).toFixed(2)}` : "No trade yet"}</CardDescription>
        </div>
        <ToggleGroup type="single" variant="outline" value={period} onValueChange={(value) => value && setPeriod(value as Period)}>
          {PERIODS.map((value) => (
            <ToggleGroupItem key={value} value={value}>
              {value}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </CardHeader>
      <CardContent>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title} candlestick chart, ${period} candles`} className="w-full">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={x0} x2={x1} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
              <text x={x1 + 6} y={y(tick) + 4} className="fill-muted-foreground" fontSize={11}>
                {(tick / 100).toFixed(2)}
              </text>
            </g>
          ))}
          {data.map((candle, index) => {
            const cx = x0 + step * index + step / 2;
            const up = candle.c >= candle.o;
            const top = y(Math.max(candle.o, candle.c));
            const bottom = y(Math.min(candle.o, candle.c));
            const color = up ? "var(--success)" : "var(--danger)";

            return (
              <g key={candle.t}>
                <line x1={cx} x2={cx} y1={y(candle.h)} y2={y(candle.l)} stroke={color} strokeWidth={1} />
                <rect x={cx - step * 0.3} width={step * 0.6} y={top} height={Math.max(1, bottom - top)} fill={up ? "none" : color} stroke={color} strokeWidth={1}>
                  <title>{`${new Date(candle.t).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC · open ${(candle.o / 100).toFixed(2)} · high ${(candle.h / 100).toFixed(2)} · low ${(candle.l / 100).toFixed(2)} · close ${(candle.c / 100).toFixed(2)}`}</title>
                </rect>
              </g>
            );
          })}
        </svg>
        <p className="mt-2 text-sm text-muted-foreground">Hollow candle: the price rose over the period. Filled: it fell. Hover a candle for its values.</p>
      </CardContent>
    </Card>
  );
}
