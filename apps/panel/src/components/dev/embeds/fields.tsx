"use client";

import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** A labelled row of the properties panel. */
export function Field({ label, children, htmlFor }: Readonly<{ label: string; children: ReactNode; htmlFor?: string }>) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function Group({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <section className="flex flex-col gap-3 border-b p-3 last:border-b-0">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** Parses what the user typed: decimals with a dot or a comma ("1.10", "1,5", ".5"); null when it is not a number yet. */
export function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(",", ".");

  if (cleaned === "" || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return null;
  }

  const value = Number(cleaned);

  return Number.isFinite(value) ? value : null;
}

/** Shown value: at most two decimals, no trailing zeros (1.1, not 1.10). */
export const formatNumber = (value: number): string => String(Math.round(value * 100) / 100);

/**
 * A number that can be typed freely, decimals included. The text is local state: nothing is rejected while typing ("1.",
 * "-", "1.10" are all fine); a valid value is applied as it is typed, and on blur or Enter the value is clamped into range
 * and the text snaps back to the real value. Arrow keys step by 1 (Shift 10, Alt 0.1).
 */
export function NumberField({
  label,
  value,
  onChange,
  min = -10_000,
  max = 10_000,
  step = 1,
  suffix,
  integer = false,
}: Readonly<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  integer?: boolean;
}>) {
  const [typing, setTyping] = useState<Readonly<{ text: string; expect: number }> | null>(null);
  const id = `num-${label.replace(/\W+/g, "-").toLowerCase()}`;
  const clamp = (next: number) => Math.min(max, Math.max(min, integer ? Math.round(next) : next));
  // While typing, keep the user's text unless the value changed from elsewhere (a drag on the canvas, an undo).
  const typed = typing !== null && Math.abs(typing.expect - value) < 0.001 ? typing.text : null;
  const parsed = typed === null ? null : parseNumber(typed);
  const text = typed ?? formatNumber(value);

  function finish() {
    if (parsed !== null && Math.abs(clamp(parsed) - value) >= 0.0005) {
      onChange(clamp(parsed));
    }

    setTyping(null);
  }

  return (
    <Field label={label} htmlFor={id}>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          className="h-9 pr-7 tabular-nums pointer-coarse:h-10"
          onFocus={(event) => event.currentTarget.select()}
          onBlur={finish}
          onChange={(event) => {
            const next = parseNumber(event.target.value);
            const valid = next !== null && next >= min && next <= max && (!integer || Number.isInteger(next));

            setTyping({ text: event.target.value, expect: valid ? next : value });

            if (valid) {
              onChange(next);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              finish();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              setTyping(null);
              event.currentTarget.blur();
            } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              const size = integer ? Math.max(1, step) : event.altKey ? 0.1 : step * (event.shiftKey ? 10 : 1);
              const next = clamp(Math.round(((parsed ?? value) + (event.key === "ArrowUp" ? size : -size)) * 1000) / 1000);

              setTyping({ text: formatNumber(next), expect: next });
              onChange(next);
            }
          }}
        />
        {suffix ? (
          <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>
        ) : null}
      </div>
    </Field>
  );
}

const split = (color: string): [string, number] => [
  color.slice(0, 7),
  color.length === 9 ? Math.round((parseInt(color.slice(7), 16) / 255) * 100) : 100,
];

const join = (rgb: string, alphaPercent: number): string =>
  alphaPercent >= 100
    ? rgb
    : `${rgb}${Math.round((alphaPercent / 100) * 255)
        .toString(16)
        .padStart(2, "0")}`;

/** `#RRGGBB` or `#RRGGBBAA`: the native color picker for the color, a percentage for transparency. */
export function ColorField({ label, value, onChange }: Readonly<{ label: string; value: string; onChange: (value: string) => void }>) {
  const [rgb, alpha] = split(value);
  const id = `color-${label.replace(/\W+/g, "-").toLowerCase()}`;

  return (
    <Field label={label} htmlFor={id}>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="color"
          value={rgb}
          aria-label={`${label} color`}
          className="h-9 w-12 pointer-coarse:h-10 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1"
          onChange={(event) => onChange(join(event.target.value, alpha))}
        />
        <div className="relative min-w-0 flex-1">
          <Input
            aria-label={`${label} opacity`}
            inputMode="numeric"
            className="h-9 pr-7 tabular-nums pointer-coarse:h-10"
            value={alpha}
            onChange={(event) => {
              const parsed = Number(event.target.value);

              if (Number.isFinite(parsed)) {
                onChange(join(rgb, Math.min(100, Math.max(0, parsed))));
              }
            }}
          />
          <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">%</span>
        </div>
      </div>
    </Field>
  );
}
