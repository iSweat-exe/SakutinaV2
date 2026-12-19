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

/**
 * A number that can be typed freely: the value is committed when it parses and is in range, and the text snaps back to the
 * real value on blur, so the user is never fighting the input.
 */
export function NumberField({
  label,
  value,
  onChange,
  min = -10_000,
  max = 10_000,
  step = 1,
  suffix,
}: Readonly<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}>) {
  const shown = String(Math.round(value * 100) / 100);
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? shown;
  const setText = setTyped;

  const id = `num-${label.replace(/\W+/g, "-").toLowerCase()}`;

  return (
    <Field label={label} htmlFor={id}>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          value={text}
          className="h-9 pr-7 tabular-nums"
          onBlur={() => setTyped(null)}
          onChange={(event) => {
            setText(event.target.value);
            const parsed = Number(event.target.value);

            if (event.target.value.trim() !== "" && Number.isFinite(parsed) && parsed >= min && parsed <= max) {
              onChange(parsed);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              const next = Math.min(
                max,
                Math.max(min, Number(text || 0) + (event.key === "ArrowUp" ? step : -step) * (event.shiftKey ? 10 : 1)),
              );

              setText(String(next));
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
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1"
          onChange={(event) => onChange(join(event.target.value, alpha))}
        />
        <div className="relative min-w-0 flex-1">
          <Input
            aria-label={`${label} opacity`}
            inputMode="numeric"
            className="h-9 pr-7 tabular-nums"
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
