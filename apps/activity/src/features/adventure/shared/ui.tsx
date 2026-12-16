import type { ReactNode } from "react";

import type { AdventureFailure } from "@sakutina/activity-protocol";
import { fmt } from "@/shared/lib/format.ts";
import { Coin } from "@/shared/ui/coin.tsx";
import { describeFailure } from "./failures.ts";
import type { Remote } from "./use-remote.ts";

/** A screen of the Adventure mode: its title, a line saying what it is for, then its content. */
export function ScreenFrame({
  title,
  hint,
  actions,
  children,
}: {
  title: string;
  hint?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="av-screen">
      <header className="av-head">
        <div>
          <h2 className="dsp av-title">{title}</h2>
          {hint && <p className="av-hint">{hint}</p>}
        </div>
        {actions}
      </header>
      <div className="av-body">{children}</div>
    </section>
  );
}

/** What to show while a view loads or when it could not: the screen's own content goes in `children`. */
export function Loaded<T>({ remote, children }: { remote: Remote<T>; children: (data: T) => ReactNode }) {
  if (remote.data) return <>{children(remote.data)}</>;

  if (remote.failure) return <Problem failure={remote.failure} onRetry={remote.reload} />;

  return <p className="av-note">Chargement…</p>;
}

export function Problem({ failure, onRetry }: { failure: AdventureFailure; onRetry: () => void }) {
  return (
    <div className="av-note" role="alert">
      <p>{describeFailure(failure)}</p>
      <button className="btn btn-g sm" onClick={onRetry}>
        Réessayer
      </button>
    </div>
  );
}

/** A coin and an amount, in the line of a price or a gain. */
export function Cost({ amount, className }: { amount: number; className?: string }) {
  return (
    <span className={`av-cost${className ? ` ${className}` : ""}`}>
      <Coin size={20} stroke={3.5} inner={6} />
      {fmt(amount)}
    </span>
  );
}

const RARITY_COLORS: Readonly<Record<string, string>> = {
  common: "#d6c8ff",
  uncommon: "#6ee7a8",
  rare: "#3fd8ff",
  epic: "#c58bff",
  legendary: "#ffcf3f",
};

/** The rarity of a resource, in its colour. */
export function RarityTag({ rarity, label }: { rarity: string; label: string }) {
  return (
    <span className="av-rarity" style={{ color: RARITY_COLORS[rarity] ?? "#fff", borderColor: RARITY_COLORS[rarity] ?? "#fff" }}>
      {label}
    </span>
  );
}

export function Meter({ value, max, label }: { value: number; max: number; label?: string }) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;

  return (
    <div className="av-meter" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
      <i style={{ width: `${percent}%` }} />
    </div>
  );
}

/** The two or three amounts a button can ask for: ×1, ×5, ×10… */
export function QuantityPicker({
  value,
  options,
  onChange,
}: {
  value: number;
  options: readonly number[];
  onChange: (value: number) => void;
}) {
  return (
    <div className="av-qty" role="group" aria-label="Quantité">
      {options.map((option) => (
        <button key={option} className={`av-qty-b${option === value ? " on" : ""}`} onClick={() => onChange(option)}>
          ×{option}
        </button>
      ))}
    </div>
  );
}
