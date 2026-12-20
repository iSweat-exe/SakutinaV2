"use client";

import { useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Icon, type IconName } from "./icon";

/** 40 px text input. Search inputs carry a leading icon; `invalid` shows the error ring. */
export function Input({
  icon,
  invalid,
  className,
  ...rest
}: Readonly<InputHTMLAttributes<HTMLInputElement> & { icon?: IconName; invalid?: boolean }>) {
  const input = (
    <input className={`inp${invalid ? " err" : ""}${className ? ` ${className}` : ""}`} aria-invalid={invalid || undefined} {...rest} />
  );
  if (!icon) return input;
  return (
    <span className="inpw">
      <Icon name={icon} />
      {input}
    </span>
  );
}

/** Label, control and help or error text, wired with ids. `children` receives the id to put on the control. */
export function Field({
  label,
  hint,
  error,
  children,
}: Readonly<{ label: string; hint?: string; error?: string; children: (id: string) => ReactNode }>) {
  const id = useId();
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <small className="bad">{error}</small> : hint && <small>{hint}</small>}
    </div>
  );
}

/** `− 6 +` for small integers, clamped to `min`..`max`. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  step = 1,
  label,
}: Readonly<{ value: number; onChange: (next: number) => void; min?: number; max?: number; step?: number; label: string }>) {
  return (
    <span className="stp" role="group" aria-label={label}>
      <button type="button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        <Icon name="minus" />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        <Icon name="plus" />
      </button>
    </span>
  );
}

/** Multi-line text input, same look as `Input`. */
export function Textarea({ invalid, className, ...rest }: Readonly<TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>) {
  return (
    <textarea className={`inp${invalid ? " err" : ""}${className ? ` ${className}` : ""}`} aria-invalid={invalid || undefined} {...rest} />
  );
}
