"use client";

import { useState, type CSSProperties } from "react";
import { compact, niceScale, segments, smoothPath } from "./chart-math";

export interface ChartDatum {
  /** x axis label ("Mon", "12/20"). */
  label: string;
  /** `null` = no data that day: the column is hidden, never drawn as zero. */
  value: number | null;
  /** Tooltip text, also the accessible name of the column. Defaults to "label: value". */
  tip?: string;
  /** Amber: a day with a problem. Bar chart only. */
  flag?: boolean;
}

interface ChartProps {
  title: string;
  /** States the unit and the period: "Messages per day, last 14 days, UTC". */
  caption: string;
  data: readonly ChartDatum[];
  /** Plot height in px (default 240). */
  height?: number;
  /** Hard limit drawn as a dashed red line with a small label. */
  limit?: { value: number; label: string };
}

const thinning = (n: number) => (n > 14 ? "t4" : n > 7 ? "t2" : "");

function Frame({
  title,
  caption,
  data,
  height = 240,
  limit,
  kind,
  children,
}: Readonly<
  ChartProps & {
    kind: "bars" | "area";
    children: (ctx: { top: number; hot: number | null; setHot: (i: number | null) => void }) => React.ReactNode;
  }
>) {
  const [hot, setHot] = useState<number | null>(null);
  const max = Math.max(0, limit?.value ?? 0, ...data.map((d) => d.value ?? 0));
  const scale = niceScale(max);
  const n = data.length;
  const cols: CSSProperties = { gridTemplateColumns: `repeat(${n},minmax(0,1fr))` };

  return (
    <figure className={`cx${kind === "area" ? " c-area" : ""}`} style={{ margin: 0 }} aria-label={title}>
      <div className="plot" style={{ height }}>
        {scale.ticks.map((t) => (
          <div key={t} className={`grid${t === 0 ? " z" : ""}`} style={{ top: `${(1 - t / scale.top) * 100}%` }}>
            <span>{compact(t)}</span>
          </div>
        ))}
        {limit && (
          <div className="lim" style={{ top: `${(1 - limit.value / scale.top) * 100}%` }}>
            <span>{limit.label}</span>
          </div>
        )}
        {children({ top: scale.top, hot, setHot })}
        <div className="bars" style={cols}>
          {data.map((d, i) => {
            const h = d.value === null ? 0 : (d.value / scale.top) * 100;
            const text = d.tip ?? `${d.label}: ${d.value === null ? "no data" : d.value.toLocaleString("en-GB")}`;
            return (
              <div
                key={`${d.label}-${i}`}
                className={`bc${hot === i ? " hot" : ""}`}
                tabIndex={d.value === null ? -1 : 0}
                role="img"
                aria-label={text}
                style={{ ["--h" as string]: `${h}%` }}
                onMouseEnter={() => d.value !== null && setHot(i)}
                onMouseLeave={() => setHot(null)}
                onFocus={() => d.value !== null && setHot(i)}
                onBlur={() => setHot(null)}
              >
                {d.value !== null && (
                  <span className={`bar${d.flag ? " flag" : ""}`} style={{ ["--h" as string]: `${h}%`, animationDelay: `${i * 28}ms` }} />
                )}
                {hot === i && d.value !== null && <span className="tip">{text}</span>}
              </div>
            );
          })}
        </div>
      </div>
      <div className={`xl ${thinning(n)}`} style={{ ...cols, marginTop: 10 }} aria-hidden="true">
        {data.map((d, i) => (
          <span key={`${d.label}-${i}`}>{d.label}</span>
        ))}
      </div>
      <figcaption className="cap">{caption}</figcaption>
    </figure>
  );
}

/** Bars grow from the baseline, one accent colour; hover washes the column and darkens the bar. */
export function BarChart(props: Readonly<ChartProps>) {
  return (
    <Frame {...props} kind="bars">
      {() => null}
    </Frame>
  );
}

/** Smoothed area/line: 2 px line, 18 % fill, revealed left to right; hovering a column shows its dot and tooltip. */
export function AreaChart(props: Readonly<ChartProps>) {
  const n = props.data.length;
  return (
    <Frame {...props} kind="area">
      {({ top }) => {
        const runs = segments(props.data.map((d) => d.value));
        return (
          <svg className="curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {runs.map((run) => {
              const pts = run.map(({ index, value }) => ({ x: ((index + 0.5) / n) * 100, y: 100 - (value / top) * 100 }));
              const line = smoothPath(pts);
              const first = pts[0];
              const last = pts[pts.length - 1];
              return (
                <g key={run[0].index}>
                  <path className="area" d={`${line}L${last.x},100L${first.x},100Z`} />
                  <path className="ln" d={line} />
                </g>
              );
            })}
          </svg>
        );
      }}
    </Frame>
  );
}
