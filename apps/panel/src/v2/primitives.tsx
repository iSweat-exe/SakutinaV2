"use client";

import Link from "next/link";
import { useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { CountUp } from "./count-up";
import { Icon, type IconName } from "./icon";
import { PageIconContext } from "./page-icon";
import type { SaveState } from "./use-auto-save";

const join = (...parts: Array<string | false | undefined>) => parts.filter(Boolean).join(" ");

type ButtonVariant = "primary" | "soft" | "quiet" | "danger";

/**
 * One primary button per page at most. `danger` is the red outline of the mockups (class `ghost`). `hold` turns the button
 * into press-and-hold: its text is the hint of a short press ("Hold to delete"), and `onClick` runs after the hold.
 */
export function Button({
  variant = "primary",
  icon,
  busy,
  href,
  hold,
  className,
  children,
  ...rest
}: Readonly<
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    icon?: IconName;
    busy?: boolean;
    href?: string;
    hold?: string;
  }
>) {
  const cls = join(
    "btn",
    variant === "soft" && "soft",
    variant === "quiet" && "quiet",
    variant === "danger" && "ghost",
    busy && "busy",
    className,
  );
  const content = (
    <>
      {children}
      {icon && <Icon name={icon} />}
    </>
  );
  if (href) {
    return (
      <Link href={href} className={cls}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} disabled={rest.disabled || busy} aria-busy={busy || undefined} data-hold={hold} {...rest}>
      {content}
    </button>
  );
}

/** Always paired with an immediate toast by the caller. 44x26 pill, knob slides with the design easing. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: Readonly<{ checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }>) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="switch"
      onClick={() => onChange(!checked)}
    >
      <span className="k" />
    </button>
  );
}

/**
 * 2 to 4 mutually exclusive views or filters. The accent pill is a clipped copy of the labels sliding over the buttons,
 * so the text changes colour exactly where the pill passes. `count` shows a mono badge after the label.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: Readonly<{
  options: ReadonlyArray<{ value: T; label: string; icon?: IconName; count?: ReactNode }>;
  value: T;
  onChange: (next: T) => void;
  label: string;
  className?: string;
}>) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const content = (o: (typeof options)[number]) => (
    <>
      {o.icon && <Icon name={o.icon} />}
      {o.label}
      {o.count !== undefined && <span className="n">{o.count}</span>}
    </>
  );
  return (
    <div
      className={join("seg n", className)}
      role="group"
      aria-label={label}
      style={{ ["--n" as string]: options.length, ["--x" as string]: index }}
    >
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {content(o)}
        </button>
      ))}
      <span className="segov" aria-hidden="true">
        {options.map((o) => (
          <span key={o.value}>{content(o)}</span>
        ))}
      </span>
    </div>
  );
}

/** The custom dropdown: native <select> is forbidden by the design system. Arrow keys, Home/End, Enter, Esc, outside click. */
export function Dropdown<T extends string>({
  options,
  value,
  onChange,
  label,
  placeholder = "Select",
  small,
  invalid,
  disabled,
}: Readonly<{
  options: ReadonlyArray<{ value: T; label: string; hint?: string; lead?: ReactNode }>;
  value: T | null;
  onChange: (next: T) => void;
  label: string;
  placeholder?: string;
  small?: boolean;
  invalid?: boolean;
  disabled?: boolean;
}>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const openMenu = () => {
    setActive(
      Math.max(
        0,
        options.findIndex((o) => o.value === value),
      ),
    );
    setOpen(true);
  };
  const pick = (v: T) => {
    onChange(v);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + options.length) % options.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(options.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(options[active].value);
    }
  };

  return (
    <div className="ddw" ref={root} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={join("dd", small && "sm", invalid && "err")}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        <span className={join("v", !current && "ph")}>
          {current?.lead}
          {current ? current.label : placeholder}
        </span>
        <Icon name="down" />
      </button>
      {open && (
        <div className="ddm" id={listId} role="listbox" aria-label={label}>
          {options.map((o, i) => (
            <button
              key={o.value}
              type="button"
              className={join("opt", i === active && "act")}
              role="option"
              aria-selected={o.value === value}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(o.value)}
            >
              {o.lead}
              <span className="grow">
                <b>{o.label}</b>
                {o.hint && <small>{o.hint}</small>}
              </span>
              {o.value === value && <Icon name="check" className="tick" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A country flag from its ISO 3166 code. An image, not an emoji: Windows draws flag emoji as two letters. */
export function Flag({ code }: Readonly<{ code: string }>) {
  const lower = code.toLowerCase();

  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static flag, size fixed by the CSS
    <img
      className="flag"
      src={`https://flagcdn.com/w40/${lower}.png`}
      srcSet={`https://flagcdn.com/w80/${lower}.png 2x`}
      width={20}
      height={15}
      alt=""
      loading="lazy"
    />
  );
}

/** 36 px icon tile; the accent variant marks "on" states and feature icons. */
export function Tile({ icon, accent }: Readonly<{ icon: IconName; accent?: boolean }>) {
  return (
    <span className={join("tile", accent && "ac")}>
      <Icon name={icon} />
    </span>
  );
}

/** Page-level state only: one sentence, one action. */
export function Banner({
  tone = "ok",
  icon,
  title,
  children,
  action,
}: Readonly<{ tone?: "ok" | "warn" | "bad"; icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }>) {
  return (
    <div className={join("banner", tone === "warn" && "warn", tone === "bad" && "bad")} role={tone === "bad" ? "alert" : "status"}>
      <span className="ok">
        <Icon name={icon ?? (tone === "ok" ? "check" : "alert")} />
      </span>
      <div className="tx">
        <h2>{title}</h2>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  );
}

/** Dot plus a word: status is never carried by colour alone. */
export function Status({ tone = "ok", children }: Readonly<{ tone?: "ok" | "warn" | "bad" | "idle"; children: ReactNode }>) {
  return <span className={join("st", tone !== "ok" && tone)}>{children}</span>;
}

/** Reserve the space of what is loading (width/height in px or CSS): the layout must not shift when data arrives. */
export function Skeleton({
  width = "100%",
  height = 16,
  className,
}: Readonly<{ width?: number | string; height?: number | string; className?: string }>) {
  return <span className={join("sk", className)} style={{ width, height }} aria-hidden="true" />;
}

export function EmptyState({ icon, title, hint, action }: Readonly<{ icon: IconName; title: string; hint?: string; action?: ReactNode }>) {
  return (
    <div className="empty-state">
      <span className="tile">
        <Icon name={icon} />
      </span>
      <b>{title}</b>
      {hint && <span>{hint}</span>}
      {action}
    </div>
  );
}

export interface Kpi {
  label: string;
  value: ReactNode;
  context?: ReactNode;
}

/** 2 to 4 numbers between two hairlines; no cards. */
export function KpiStrip({ items }: Readonly<{ items: readonly Kpi[] }>) {
  return (
    <div className="kpis" style={{ ["--k" as string]: items.length }}>
      {items.map((k, i) => (
        <div className="kpi" key={k.label}>
          <span className="l">{k.label}</span>
          <span className="v">{typeof k.value === "string" ? <CountUp text={k.value} index={i} /> : k.value}</span>
          {k.context && <span className="f">{k.context}</span>}
        </div>
      ))}
    </div>
  );
}

/** The header slot of settings pages: a check that pops once saved, faded while "Saving…". */
export function SaveStatus({ state }: Readonly<{ state: SaveState }>) {
  const text = state === "saving" ? "Saving…" : state === "error" ? "Not saved" : "All changes saved";
  return (
    <span className={join("saved", state === "saving" && "busy")} data-state={state} aria-live="polite">
      <Icon name={state === "error" ? "alert" : "check"} />
      {text}
    </span>
  );
}

/**
 * Title, one-line purpose on the left; the status slot or the single primary action on the right. The title carries the
 * icon of the page's sidebar entry; `icon` gives one to a page that has no entry.
 */
export function PageHeader({
  title,
  description,
  icon,
  children,
}: Readonly<{ title: string; description: string; icon?: IconName; children?: ReactNode }>) {
  const current = useContext(PageIconContext);
  const shown = icon ?? current;
  return (
    <header className="head">
      <div>
        <h1 className={shown ? "tt" : undefined}>
          {shown && <Icon name={shown} />}
          <span>{title}</span>
        </h1>
        <p className="sub">{description}</p>
      </div>
      {children && <div className="tools">{children}</div>}
    </header>
  );
}

export function Section({
  title,
  caption,
  aside,
  children,
}: Readonly<{ title: string; caption?: string; aside?: ReactNode; children: ReactNode }>) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div className="sh">
        <div>
          <h2 className="t">{title}</h2>
          {caption && <p>{caption}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Inline progress: a 4 px track with the figure next to it ("3/5"). */
export function Meter({ value, max, label }: Readonly<{ value: number; max: number; label: string }>) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={join("meter", percent >= 100 && "done")}>
      <i
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(value, max)}
        style={{ ["--p" as string]: `${percent}%` }}
      />
      <span>
        {value.toLocaleString("en-GB")}/{max.toLocaleString("en-GB")}
      </span>
    </div>
  );
}

/** Short mono token: amounts, ids, command names. */
export function Tag({ tone, icon, children }: Readonly<{ tone?: "ac" | "warn" | "bad"; icon?: IconName; children: ReactNode }>) {
  return (
    <span className={join("tag", tone)}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}
