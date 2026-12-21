"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icon";

export type ToastTone = "success" | "info" | "warning" | "error";
export interface ToastOptions {
  /** Makes the change reversible: adds an Undo button that calls this, then dismisses the toast. */
  undo?: () => void;
  /** A toast with the same key replaces the previous one instead of piling up. */
  key?: string;
}

interface Item {
  id: number;
  seq: number;
  tone: ToastTone;
  dur: number;
  key?: string;
  text: string;
  undo?: () => void;
  entered: boolean;
  leaving: boolean;
  rev: number;
  idx: number;
}

const RANK: Record<ToastTone, number> = { error: 3, warning: 2, success: 1, info: 0 };
const DURATION: Record<ToastTone, number> = { error: 8000, warning: 6000, success: 4500, info: 4500 };
const ICON: Record<ToastTone, IconName> = { success: "check", info: "info", warning: "alert", error: "alert" };
const MAX_LIVE = 5;
const LEAVE_MS = 440;
const STEP = 70;
const HEIGHT = 60;

type Say = (text: string, options?: ToastOptions) => void;
interface Toaster {
  ok: Say;
  info: Say;
  warn: Say;
  bad: Say;
}

const ToastContext = createContext<Toaster | null>(null);

/** `toast.ok("Polls turned on", { undo })`. Past tense, specific; errors outrank the rest and stay longer. */
export function useToast(): Toaster {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside <V2Root>");
  return value;
}

const byPriority = (a: Item, b: Item) => RANK[a.tone] - RANK[b.tone] || a.seq - b.seq;

export function ToastProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [items, setItems] = useState<Item[]>([]);
  const [hover, setHover] = useState(false);
  const counter = useRef(0);

  const say = useCallback((tone: ToastTone, text: string, options?: ToastOptions) => {
    const seq = ++counter.current;
    setItems((prev) => {
      const existing = options?.key ? prev.find((t) => t.key === options.key && !t.leaving) : undefined;
      let next: Item[];
      if (existing) {
        next = prev.map((t) =>
          t.id === existing.id ? { ...t, text, tone, seq, undo: options?.undo, dur: DURATION[tone], rev: t.rev + 1 } : t,
        );
      } else {
        next = [
          ...prev,
          {
            id: seq,
            seq,
            tone,
            dur: DURATION[tone],
            key: options?.key,
            text,
            undo: options?.undo,
            entered: false,
            leaving: false,
            rev: 0,
            idx: 0,
          },
        ];
      }
      const live = next.filter((t) => !t.leaving).sort(byPriority);
      if (live.length > MAX_LIVE) {
        const oldest = live[0];
        next = next.map((t) => (t.id === oldest.id ? { ...t, leaving: true } : t));
      }
      return next;
    });
  }, []);

  const close = useCallback((id: number) => {
    setItems((prev) => {
      const live = prev.filter((t) => !t.leaving).sort(byPriority);
      return prev.map((t) => (t.id === id && !t.leaving ? { ...t, leaving: true, idx: live.length - 1 - live.indexOf(t) } : t));
    });
  }, []);

  const remove = useCallback((id: number) => setItems((prev) => prev.filter((t) => t.id !== id)), []);
  const markEntered = useCallback((id: number) => setItems((prev) => prev.map((t) => (t.id === id ? { ...t, entered: true } : t))), []);
  const clearAll = useCallback(() => setItems((prev) => prev.map((t) => (t.leaving ? t : { ...t, leaving: true }))), []);

  const api = useMemo<Toaster>(
    () => ({
      ok: (text, o) => say("success", text, o),
      info: (text, o) => say("info", text, o),
      warn: (text, o) => say("warning", text, o),
      bad: (text, o) => say("error", text, o),
    }),
    [say],
  );

  const live = items.filter((t) => !t.leaving).sort(byPriority);
  const n = live.length;
  const expanded = hover && n > 0;

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className={`tstack${expanded ? " hov" : ""}`}
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        style={{ height: expanded ? Math.max(HEIGHT, n * STEP - 10) : HEIGHT, pointerEvents: expanded ? "auto" : "none" }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
      >
        {expanded && n > 1 && (
          <button className="tclear" onClick={clearAll}>
            Clear all
          </button>
        )}
        {items.map((t) => (
          <ToastView
            key={t.id}
            item={t}
            idx={t.leaving ? t.idx : n - 1 - live.indexOf(t)}
            total={n}
            expanded={expanded}
            onClose={close}
            onGone={remove}
            onEntered={markEntered}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({
  item,
  idx,
  total,
  expanded,
  onClose,
  onGone,
  onEntered,
}: Readonly<{
  item: Item;
  idx: number;
  total: number;
  expanded: boolean;
  onClose: (id: number) => void;
  onGone: (id: number) => void;
  onEntered: (id: number) => void;
}>) {
  const { id, tone, text, undo, entered, leaving, rev, dur } = item;
  const left = useRef(dur);
  const startedAt = useRef(0);

  useEffect(() => {
    const h = setTimeout(() => onEntered(id), 40);
    return () => clearTimeout(h);
  }, [id, onEntered]);

  useEffect(() => {
    if (!leaving) return;
    const h = setTimeout(() => onGone(id), LEAVE_MS);
    return () => clearTimeout(h);
  }, [leaving, id, onGone]);

  // Declared before the timer effect: on a new `rev` (same key, new text) the countdown restarts from the full duration.
  useEffect(() => {
    left.current = dur;
  }, [rev, dur]);

  // The countdown pauses while the stack is hovered and resumes with what remained.
  useEffect(() => {
    if (leaving || expanded) return;
    startedAt.current = performance.now();
    const h = setTimeout(() => onClose(id), left.current);
    return () => {
      clearTimeout(h);
      left.current = Math.max(400, left.current - (performance.now() - startedAt.current));
    };
  }, [leaving, expanded, rev, id, onClose]);

  let transform: string;
  let opacity: number;
  let blur: number;
  let radius = 16;
  if (!entered) {
    transform = "translateY(150%) scale(0.62,1.42)";
    opacity = 0;
    blur = 8;
    radius = 30;
  } else if (leaving) {
    transform = "translateY(80%) scale(0.82,0.5)";
    opacity = 0;
    blur = 6;
    radius = 26;
  } else if (expanded) {
    transform = `translateY(${-idx * STEP}px)`;
    opacity = 1;
    blur = 0;
  } else {
    transform = `translateY(${-idx * 9}px) scale(${1 - idx * 0.055})`;
    opacity = idx === 0 ? 1 : Math.max(0, 0.9 - idx * 0.28);
    blur = 0;
  }

  return (
    <div
      className={`toast k-${tone}${leaving ? " out" : ""}`}
      role={tone === "error" ? "alert" : "status"}
      style={{
        transform,
        opacity,
        filter: `blur(${blur}px)`,
        borderRadius: radius,
        zIndex: 100 - idx,
        // Unstacking is staggered, newest first.
        transitionDelay: expanded && entered && !leaving ? `${idx * 30}ms` : "0ms",
      }}
    >
      <span className="ti">
        <Icon name={ICON[tone]} />
      </span>
      <span className="tt">{text}</span>
      {!expanded && idx === 0 && total > 1 && !leaving && <span className="tn">+{total - 1}</span>}
      {undo && (
        <button
          className="tu"
          onClick={() => {
            undo();
            onClose(id);
          }}
        >
          Undo
        </button>
      )}
      <button className="tclose" aria-label="Dismiss" onClick={() => onClose(id)}>
        <Icon name="x" />
      </button>
      <i className={`tp a${rev % 2}`} style={{ animationDuration: `${dur}ms`, animationPlayState: expanded ? "paused" : "running" }} />
    </div>
  );
}
