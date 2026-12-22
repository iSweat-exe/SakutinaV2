"use client";

import { useState, type PointerEvent } from "react";
import { number, short } from "@/lib/format";

interface Point {
  label: string;
  value: number;
  tip: string;
}

/** A round step so that the four intervals cover the values without starting at zero. */
function scale(values: readonly number[]): { lo: number; hi: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || Math.max(1, Math.abs(max) * 0.1);
  const raw = (spread * 1.1) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  let lo = Math.floor(min / step) * step;
  while (lo + 4 * step < max) {
    step *= 1.25;
    lo = Math.floor(min / step) * step;
  }
  return { lo: Math.max(0, lo), hi: Math.max(0, lo) + 4 * step };
}

/** The circulation curve of the mockup: dashed grid, one dot per day and a value that follows the pointer. */
export function BalanceChart({ title, data }: Readonly<{ title: string; data: readonly Point[] }>) {
  const [at, setAt] = useState<number | null>(null);
  if (data.length === 0) return null;
  const { lo, hi } = scale(data.map((point) => point.value));
  const last = Math.max(1, data.length - 1);
  const x = (index: number) => (index / last) * 100;
  const y = (value: number) => ((value - lo) / (hi - lo)) * 100;
  const line = data.map((point, index) => `${index ? "L" : "M"}${x(index) * 6} ${240 - y(point.value) * 2.4}`).join(" ");

  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
  };
  let cursor: { left: number; bottom: number; value: number; label: string } | null = null;
  if (at !== null) {
    const position = at * (data.length - 1);
    const index = Math.min(Math.max(0, data.length - 2), Math.floor(position));
    const next = data[Math.min(data.length - 1, index + 1)];
    const value = data[index].value + (next.value - data[index].value) * (position - index);
    cursor = { left: at * 100, bottom: y(value), value, label: data[Math.round(position)].label };
  }

  return (
    <>
      <div
        className={cursor ? "bch on" : "bch"}
        role="img"
        aria-label={`${title}: ${data.map((point) => point.tip).join(", ")}`}
        onPointerMove={scrub}
        onPointerDown={scrub}
        onPointerLeave={() => setAt(null)}
        onPointerCancel={() => setAt(null)}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div className="gl" key={i} style={{ bottom: `${i * 25}%` }}>
            <span>{short(lo + ((hi - lo) * i) / 4)}</span>
          </div>
        ))}
        <svg viewBox="0 0 600 240" preserveAspectRatio="none" aria-hidden="true">
          <path className="bar" d={`${line} L600 240 L0 240 Z`} />
          <path className="bln" d={line} vectorEffect="non-scaling-stroke" />
        </svg>
        {data.map((point, index) => (
          <span className="bdot" key={point.label + index} style={{ left: `${x(index)}%`, bottom: `${y(point.value)}%` }} />
        ))}
        {cursor && (
          <>
            <i className="scl" style={{ left: `${cursor.left}%` }} />
            <i className="scd" style={{ left: `${cursor.left}%`, bottom: `${cursor.bottom}%` }} />
            <span
              className="sct"
              style={{
                left: `clamp(44px, ${cursor.left}%, calc(100% - 44px))`,
                bottom: `calc(${cursor.bottom}% + 14px)`,
              }}
            >
              <b>{number(Math.round(cursor.value))}</b>
              <small>{cursor.label}</small>
            </span>
          </>
        )}
      </div>
      <div className="bxl" aria-hidden="true">
        {data.map((point, index) => (
          <span key={point.label + index}>{point.label}</span>
        ))}
      </div>
    </>
  );
}
