"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, addMonths, formatIso, formatMonth, monthGrid, parseIso, todayIso } from "./calendar";
import { Icon } from "./icon";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/**
 * The custom date picker (native date inputs are forbidden). Value is an ISO date (`2026-12-20`) or null.
 * Keyboard: arrows move by day and week, PageUp/PageDown by month, Enter picks, Esc closes.
 */
export function DatePicker({
  value,
  onChange,
  label,
  placeholder = "Choose a date",
  min,
  max,
  clearable = true,
  small,
}: Readonly<{
  value: string | null;
  onChange: (next: string | null) => void;
  label: string;
  placeholder?: string;
  min?: string;
  max?: string;
  clearable?: boolean;
  small?: boolean;
}>) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  return (
    <div className="ddw" ref={root} onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))}>
      <button
        type="button"
        className={`dd${small ? " sm" : ""}`}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={`v${value ? "" : " ph"}`}>{value ? formatIso(value) : placeholder}</span>
        <Icon name="cal" />
      </button>
      {open && (
        <Calendar
          label={label}
          value={value}
          min={min}
          max={max}
          clearable={clearable}
          onPick={(iso) => {
            onChange(iso);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function Calendar({
  label,
  value,
  min,
  max,
  clearable,
  onPick,
}: Readonly<{
  label: string;
  value: string | null;
  min?: string;
  max?: string;
  clearable: boolean;
  onPick: (iso: string | null) => void;
}>) {
  const today = useMemo(() => todayIso(), []);
  const start = (value && parseIso(value)) || parseIso(today);
  const [view, setView] = useState({ year: start?.year ?? 1970, month: start?.month ?? 0 });
  const [focus, setFocus] = useState(value ?? today);
  const grid = useRef<HTMLDivElement>(null);

  const cells = useMemo(() => monthGrid(view.year, view.month), [view]);
  const blocked = (iso: string) => (min !== undefined && iso < min) || (max !== undefined && iso > max);

  // Focus follows the highlighted day, including on open, so the keyboard works at once.
  useEffect(() => {
    grid.current?.querySelector<HTMLElement>(`[data-iso="${focus}"]`)?.focus({ preventScroll: true });
  }, [focus, view]);

  const go = (iso: string) => {
    const p = parseIso(iso);
    if (!p) return;
    setFocus(iso);
    if (p.year !== view.year || p.month !== view.month) setView({ year: p.year, month: p.month });
  };

  const shiftMonth = (delta: number) => {
    const next = addMonths(view.year, view.month, delta);
    setView(next);
    setFocus(`${next.year}-${String(next.month + 1).padStart(2, "0")}-01`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in step) {
      e.preventDefault();
      go(addDays(focus, step[e.key]));
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      shiftMonth(e.key === "PageUp" ? -1 : 1);
    }
  };

  return (
    <div className="cal" role="dialog" aria-label={`Choose: ${label}`} onKeyDown={onKeyDown}>
      <div className="calh">
        <div className="calt" aria-live="polite">
          <span className="calm" key={`${view.year}-${view.month}`}>
            {formatMonth(view.year, view.month)}
          </span>
        </div>
        <button type="button" className="calb" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
          <Icon name="cl" />
        </button>
        <button type="button" className="calb" aria-label="Next month" onClick={() => shiftMonth(1)}>
          <Icon name="cr" />
        </button>
      </div>
      <div className="calw" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="calg" ref={grid} role="grid">
        {cells.map((c) => (
          <button
            key={c.iso}
            type="button"
            data-iso={c.iso}
            className={`cd${c.inMonth ? "" : " out"}${c.iso === today ? " today" : ""}${c.iso === value ? " sel" : ""}`}
            aria-label={formatIso(c.iso)}
            aria-pressed={c.iso === value}
            disabled={blocked(c.iso)}
            tabIndex={c.iso === focus ? 0 : -1}
            onClick={() => onPick(c.iso)}
          >
            <span>{c.day}</span>
          </button>
        ))}
      </div>
      <div className="calf">
        {clearable ? (
          <button type="button" className="calx" onClick={() => onPick(null)}>
            Clear
          </button>
        ) : (
          <span />
        )}
        <button type="button" className={`calx${value === today ? " on" : ""}`} disabled={blocked(today)} onClick={() => onPick(today)}>
          Today
        </button>
      </div>
    </div>
  );
}
