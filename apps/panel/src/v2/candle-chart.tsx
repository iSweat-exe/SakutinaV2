"use client";

import { useState } from "react";
import { Segmented } from "./primitives";
import { PERIODS, type Candle, type Period } from "@/lib/panel-db/market/market-schema";

const WIDTH = 800;
const HEIGHT = 300;
const price = (cents: number) => (cents / 100).toFixed(2);
const stamp = (t: number) => `${new Date(t).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`;

/**
 * Candlesticks in plain SVG (no chart library): hollow when the price rose over the period, filled when it fell, so the
 * colour is never the only signal. Hover or focus a candle to read its open, high, low and close.
 */
export function CandleChart({ title, candles }: Readonly<{ title: string; candles: Readonly<Record<Period, ReadonlyArray<Candle>>> }>) {
  const [period, setPeriod] = useState<Period>("1H");
  const [hover, setHover] = useState<number | null>(null);
  const data = candles[period];
  const low = Math.min(...data.map((candle) => candle.l));
  const high = Math.max(...data.map((candle) => candle.h));
  const span = Math.max(1, high - low);
  const step = WIDTH / Math.max(1, data.length);
  const y = (value: number) => HEIGHT - 8 - ((value - low) / span) * (HEIGHT - 16);
  const percent = (value: number) => ((value - low) / span) * 100;
  const last = data[data.length - 1];
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => low + span * fraction);
  const hovered = hover === null ? null : data[hover];

  return (
    <section aria-label={title} onMouseLeave={() => setHover(null)}>
      <div className="mkh">
        <div>
          <b>{title}</b>
          <small>
            {last ? (
              <>
                Last price <span className="mono">{price(last.c)}</span>
              </>
            ) : (
              "No trade yet"
            )}
          </small>
        </div>
        <Segmented
          label="Candle period"
          options={PERIODS.map((value) => ({ value, label: value }))}
          value={period}
          onChange={(next) => {
            setPeriod(next);
            setHover(null);
          }}
        />
      </div>
      <div className="mkro" aria-live="polite">
        {hovered
          ? `${stamp(hovered.t)} · O ${price(hovered.o)} · H ${price(hovered.h)} · L ${price(hovered.l)} · C ${price(hovered.c)}`
          : ""}
      </div>
      <div className="mkw">
        <div className="mkc">
          {ticks.map((tick) => (
            <div key={tick} className="gl" style={{ bottom: `${percent(tick)}%` }} />
          ))}
          {last && <div className="ls" style={{ bottom: `${percent(last.c)}%` }} />}
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={`${title}, ${period} candles`}>
            {data.map((candle, index) => {
              const cx = step * index + step / 2;
              const down = candle.c < candle.o;
              const top = y(Math.max(candle.o, candle.c));
              const bottom = y(Math.min(candle.o, candle.c));
              return (
                <g key={candle.t}>
                  <line className={`mkwk${down ? " dn" : ""}`} x1={cx} x2={cx} y1={y(candle.h)} y2={y(candle.l)} />
                  <rect
                    className={`mkk${down ? " dn" : ""}`}
                    x={cx - step * 0.3}
                    width={step * 0.6}
                    y={top}
                    height={Math.max(1, bottom - top)}
                  />
                  <rect className="mkhit" x={cx - step / 2} width={step} y={0} height={HEIGHT} onMouseEnter={() => setHover(index)} />
                </g>
              );
            })}
          </svg>
        </div>
        <div className="mkax">
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${percent(tick)}%` }}>
              {price(tick)}
            </span>
          ))}
          {last && (
            <span className="lastp" style={{ bottom: `${percent(last.c)}%` }}>
              {price(last.c)}
            </span>
          )}
        </div>
      </div>
      <p className="mkn">Hollow candle: the price rose over the period. Filled: it fell. Hover a candle for its values.</p>
    </section>
  );
}
