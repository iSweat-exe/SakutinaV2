"use client";

/** The − value + control of the mockup. */
export function Stepper({
  label,
  value,
  min,
  max,
  step,
  text,
  onChange,
}: Readonly<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  text: string;
  onChange: (next: number) => void;
}>) {
  return (
    <div className="stp" role="group" aria-label={label}>
      <button type="button" aria-label="Decrease" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        &minus;
      </button>
      <span className="sv">{text}</span>
      <button type="button" aria-label="Increase" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  );
}
