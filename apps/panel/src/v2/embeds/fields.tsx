"use client";

import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/v2";

/** A labelled row of the properties drawer. */
export function Row({ label, hint, bad, children }: Readonly<{ label?: string; hint?: string; bad?: boolean; children: ReactNode }>) {
  return (
    <div className="f2">
      {label ? <span className="fl2">{label}</span> : null}
      {children}
      {hint ? <span className={`hint${bad ? " bad" : ""}`}>{hint}</span> : null}
    </div>
  );
}

/** A small caps title that splits the drawer into sections. */
export function Section({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="sech">
      <span>{children}</span>
    </div>
  );
}

/** Parses what the user typed: decimals with a dot or a comma ("1.10", "1,5", ".5"); null when it is not a number yet. */
export function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(",", ".");

  if (cleaned === "" || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;

  const value = Number(cleaned);

  return Number.isFinite(value) ? value : null;
}

/** Shown value: at most two decimals, no trailing zeros (1.1, not 1.10). */
export const formatNumber = (value: number): string => String(Math.round(value * 100) / 100);

/**
 * A number that can be typed freely, decimals included. The text is local state: nothing is rejected while typing; a valid
 * value is applied as it is typed, and on blur or Enter it is clamped and the text snaps back. Arrow keys step by 1
 * (Shift 10, Alt 0.1).
 */
export function NumField({
  label,
  prefix,
  value,
  onChange,
  min = -10_000,
  max = 10_000,
  step = 1,
  suffix,
  integer = false,
  small = false,
}: Readonly<{
  label: string;
  /** Short mark inside the field (X, Y, W…); the label stays the accessible name. */
  prefix?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  integer?: boolean;
  small?: boolean;
}>) {
  const [typing, setTyping] = useState<Readonly<{ text: string; expect: number }> | null>(null);
  const clamp = (next: number) => Math.min(max, Math.max(min, integer ? Math.round(next) : next));
  // While typing, keep the user's text unless the value changed from elsewhere (a drag on the canvas, an undo).
  const typed = typing !== null && Math.abs(typing.expect - value) < 0.001 ? typing.text : null;
  const parsed = typed === null ? null : parseNumber(typed);
  const text = typed ?? formatNumber(value);

  function finish() {
    if (parsed !== null && Math.abs(clamp(parsed) - value) >= 0.0005) onChange(clamp(parsed));

    setTyping(null);
  }

  return (
    <label className={`wnf${small ? " sm" : ""}`}>
      {prefix ? <em>{prefix}</em> : null}
      <input
        className="ti2 num"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        value={text}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={finish}
        onChange={(event) => {
          const next = parseNumber(event.target.value);
          const valid = next !== null && next >= min && next <= max && (!integer || Number.isInteger(next));

          setTyping({ text: event.target.value, expect: valid ? next : value });

          if (valid) onChange(next);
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
      {suffix ? <span className="u">{suffix}</span> : null}
    </label>
  );
}

/** A segmented choice with the sliding thumb of the design system. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: Readonly<{ label: string; value: T; options: ReadonlyArray<{ value: T; label: string }>; onChange: (next: T) => void }>) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  return (
    <div className="seg segn" role="group" aria-label={label} style={{ ["--n" as string]: options.length, ["--x" as string]: index }}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function SquareButton({
  icon,
  label,
  on,
  onClick,
  disabled,
}: Readonly<{ icon: IconName; label: string; on?: boolean; onClick: () => void; disabled?: boolean }>) {
  return (
    <button
      type="button"
      className={`sqb${on ? " true" : ""}`}
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

/* ---- Colour ---- */

type Hsv = Readonly<{ h: number; s: number; v: number }>;

const SWATCHES = ["#ffffff", "#f4f4f5", "#a1a1aa", "#27272a", "#000000", "#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899"];
const recentStore = {
  list: [] as readonly string[],
  remember(color: string) {
    this.list = [color, ...this.list.filter((candidate) => candidate !== color)].slice(0, 6);
  },
};

function parseHex(color: string): { r: number; g: number; b: number; a: number } | null {
  const match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color);

  if (!match) return null;

  const n = parseInt(match[1]!, 16);

  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: match[2] ? parseInt(match[2], 16) / 255 : 1 };
}

const byte = (n: number) =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, "0");

function toHex({ r, g, b }: { r: number; g: number; b: number }, alpha: number): string {
  return `#${byte(r)}${byte(g)}${byte(b)}${alpha >= 0.995 ? "" : byte(alpha * 255)}`;
}

function rgbToHsv({ r, g, b }: { r: number; g: number; b: number }): Hsv {
  const [R, G, B] = [r / 255, g / 255, b / 255] as const;
  const max = Math.max(R, G, B);
  const d = max - Math.min(R, G, B);
  const h = d === 0 ? 0 : max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;

  return { h: h * 60, s: max === 0 ? 0 : d / max, v: max };
}

function hsvToRgb({ h, s, v }: Hsv): { r: number; g: number; b: number } {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;

    return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  };

  return { r: f(5), g: f(3), b: f(1) };
}

/** Drags inside `element`, reporting the pointer as 0..1 on both axes until the button is released. */
function useDrag(onMove: (x: number, y: number) => void) {
  return (event: React.PointerEvent<HTMLElement>) => {
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    const report = (clientX: number, clientY: number) =>
      onMove(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)), Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)));

    element.setPointerCapture(event.pointerId);
    report(event.clientX, event.clientY);

    const move = (e: PointerEvent) => report(e.clientX, e.clientY);
    const up = () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
    };

    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
  };
}

/** `#RRGGBB` or `#RRGGBBAA`: a swatch that opens a picker (saturation square, hue, opacity), a hex field, and quick swatches. */
export function ColorField({ label, value, onChange }: Readonly<{ label: string; value: string; onChange: (value: string) => void }>) {
  const [open, setOpen] = useState(false);
  const [hexText, setHexText] = useState<string | null>(null);
  // The hue is kept apart: at zero saturation or brightness it cannot be read back from the colour.
  const [hue, setHue] = useState(0);
  const [recent, setRecent] = useState<readonly string[]>(recentStore.list);
  const rgb = parseHex(value) ?? { r: 0, g: 0, b: 0, a: 1 };
  const base = rgbToHsv(rgb);
  const hsv: Hsv = { ...base, h: base.s === 0 || base.v === 0 ? hue : base.h };

  const apply = (next: Hsv, alpha = rgb.a) => {
    setHue(next.h);
    onChange(toHex(hsvToRgb(next), alpha));
  };
  const remember = (color: string) => {
    recentStore.remember(color);
    setRecent(recentStore.list);
  };
  const pick = (color: string) => {
    remember(color);
    onChange(color);
  };
  const sv = useDrag((x, y) => apply({ h: hsv.h, s: x, v: 1 - y }));
  const hueDrag = useDrag((x) => apply({ ...hsv, h: x * 360 }));
  const alphaDrag = useDrag((x) => apply(hsv, Math.round(x * 100) / 100));
  const opaque = toHex(hsvToRgb(hsv), 1);
  const hexShown = hexText ?? value.toUpperCase();

  return (
    <>
      <div className="clr">
        <button
          type="button"
          className={`cprev${open ? " on" : ""}`}
          style={{ ["--c" as string]: value }}
          aria-label={`${label}: open color picker`}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          <i />
        </button>
        <input
          className="ti2 hexi"
          type="text"
          spellCheck={false}
          aria-label={`${label} hex`}
          value={hexShown}
          onChange={(event) => {
            const text = event.target.value.startsWith("#") ? event.target.value : `#${event.target.value}`;

            setHexText(text);

            if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text)) onChange(text.toLowerCase());
          }}
          onBlur={() => {
            if (hexText && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hexText)) remember(hexText.toLowerCase());

            setHexText(null);
          }}
        />
      </div>
      <div className={`cpw${open ? " on" : ""}`} aria-hidden={!open}>
        <div className="cpi">
          <div className="cpk">
            <div className="sv" style={{ ["--h" as string]: Math.round(hsv.h) }} onPointerDown={sv}>
              <i style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: opaque }} />
            </div>
            <div className="cprow">
              <div className="cpsl">
                <div className="hue" onPointerDown={hueDrag}>
                  <i style={{ left: `${(hsv.h / 360) * 100}%` }} />
                </div>
                <div className="alp" style={{ ["--c" as string]: opaque }} onPointerDown={alphaDrag}>
                  <i style={{ left: `${rgb.a * 100}%` }} />
                </div>
              </div>
              <span className="mono al">{Math.round(rgb.a * 100)}%</span>
            </div>
          </div>
        </div>
      </div>
      <div className="sws">
        {SWATCHES.map((color) => (
          <button
            key={color}
            type="button"
            className={`swt${value.slice(0, 7).toLowerCase() === color ? " on" : ""}`}
            style={{ ["--c" as string]: color }}
            aria-label={color}
            onClick={() => pick(toHex(parseHex(color)!, rgb.a))}
          />
        ))}
      </div>
      {recent.length > 0 ? (
        <div className="rec">
          <span className="mono">Recent</span>
          <div className="sws">
            {recent.map((color) => (
              <button
                key={color}
                type="button"
                className={`swt${value.toLowerCase() === color ? " on" : ""}`}
                style={{ ["--c" as string]: color }}
                aria-label={color}
                onClick={() => onChange(color)}
              />
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
