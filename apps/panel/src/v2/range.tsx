"use client";

/** A slider with its value written next to it; `text` is the formatted value ("30 s", "2.5%"). */
export function Range({
  label,
  min,
  max,
  step = 1,
  value,
  text,
  onChange,
}: Readonly<{ label: string; min: number; max: number; step?: number; value: number; text: string; onChange: (value: number) => void }>) {
  return (
    <span className="rng">
      <input
        className="rngi"
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ["--p" as string]: `${Math.round(((value - min) / (max - min)) * 100)}%` }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="rngv">{text}</span>
    </span>
  );
}
