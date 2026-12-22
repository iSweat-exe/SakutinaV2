"use client";

import type { CSSProperties, ReactNode } from "react";

/**
 * The segmented control of the mockup: a filled pill slides over the chosen option, its labels repeated in an overlay so
 * they turn light exactly where the pill is.
 */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: Readonly<{
  label: string;
  options: ReadonlyArray<Readonly<{ value: T; label: ReactNode; faded?: boolean }>>;
  value: T;
  onChange: (next: T) => void;
}>) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  return (
    <div className="mseg" role="group" aria-label={label} style={{ "--n": options.length, "--x": index } as CSSProperties}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.faded ? "z" : undefined}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
      <span className="mseg-ov" aria-hidden="true">
        {options.map((option) => (
          <span key={option.value}>{option.label}</span>
        ))}
      </span>
    </div>
  );
}
