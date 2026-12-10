import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

export const fmt = (n: number): string => n.toLocaleString("fr-FR");

/** Pastel avatar colours of the design, picked from the Discord id so a player keeps one colour everywhere. */
const PALETTE = ["#ff9ec4", "#ffcf3f", "#7be0ff", "#b69cff", "#9af0a8", "#ffb36b", "#f4e36a"];

export function colorOf(memberId: string): string {
  let hash = 0;

  for (const char of memberId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;

  return PALETTE[hash % PALETTE.length]!;
}

export const initialOf = (name: string): string => (name.trim().charAt(0) || "?").toUpperCase();

export function Coin({ size = 26, stroke = 3, inner = 6.5 }: { size?: number; stroke?: number; inner?: number }) {
  return (
    <svg className="coin" width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="12" fill="#ffcf3f" stroke="#170b38" strokeWidth={stroke} />
      <circle cx="14" cy="14" r={inner} fill="none" stroke="#c98a00" strokeWidth={stroke - 0.5} />
    </svg>
  );
}

/** Discord profile picture relayed by the server; null once it failed to load, so the caller can show its fallback. */
export function Photo({ id, className = "avimg", onFail }: { id: string; className?: string; onFail?: () => void }) {
  const [failed, setFailed] = useState(false);

  if (failed) return null;

  return (
    <img
      className={className}
      src={`/api/activity/avatar/${id}`}
      alt=""
      draggable={false}
      onError={() => {
        setFailed(true);
        onFail?.();
      }}
    />
  );
}

export function Avatar({ id, name, size, font, style, className = "" }: { id: string; name: string; size: number; font: number; style?: CSSProperties; className?: string }) {
  return (
    <div className={`av ${className}`} style={{ width: size, height: size, fontSize: font, background: colorOf(id), ...style }}>
      {initialOf(name)}
      <Photo id={id} />
    </div>
  );
}

export function Back() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M10 2 4 8l6 6" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LevelBadge({ level, percent }: { level: number; percent: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div className="dsp" style={{ fontSize: 20, background: "var(--c)", color: "var(--ink)", border: "3px solid var(--ink)", borderRadius: 12, padding: "4px 9px", boxShadow: "0 3px 0 var(--ink)" }}>
        Niv {level}
      </div>
      <div className="xp" style={{ width: 96 }}>
        <i style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export const percentOf = (level: { into: number; needed: number } | null): number => (level && level.needed > 0 ? Math.round((level.into / level.needed) * 100) : 0);

/** The wallet pill pulses each time its value moves, and the number runs from the old value to the new one. */
export function WalletPill({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [pulse, setPulse] = useState(0);
  const from = useRef(value);

  useEffect(() => {
    if (value === from.current) return;

    const start = from.current;
    const steps = 22;
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      setShown(Math.round(start + (value - start) * (step / steps)));

      if (step >= steps) {
        clearInterval(timer);
        setPulse((n) => n + 1);
      }
    }, 28);

    from.current = value;

    return () => clearInterval(timer);
  }, [value]);

  return (
    <div className={`pill wp${pulse % 2}`}>
      <Coin />
      <span className="dsp" style={{ fontSize: 22 }}>{fmt(shown)}</span>
    </div>
  );
}

export function Tag({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <span className="tag" style={style}>{children}</span>;
}

export const DENOMINATIONS: readonly (readonly [number, string])[] = [
  [100, "#ffcf3f"],
  [25, "#8b4dff"],
  [10, "#3fd8ff"],
  [5, "#ff4f8b"],
];

export const chipRing = (color: string): string => `repeating-conic-gradient(#fff 0 15deg,${color} 15deg 30deg)`;
