"use client";

import { useSyncExternalStore } from "react";
import { LANGUAGE_IDS, type Language } from "./languages";
import { PREFS_KEY, THEME_KEY } from "./prefs-script";

export const THEMES = ["light", "dark", "system"] as const;
export const TINTS = ["green", "teal", "blue", "plum", "amber"] as const;
export const TEXT_SIZES = ["s", "m", "l"] as const;

export type Theme = (typeof THEMES)[number];
export type Tint = (typeof TINTS)[number];
export type TextSize = (typeof TEXT_SIZES)[number];
export interface Prefs {
  theme: Theme;
  tint: Tint;
  size: TextSize;
  /** "Reduce motion": no animation and no transition, on top of what the system setting already asks. */
  calm: boolean;
  /** The language picked in the Settings window. The panel is not translated yet: only the choice is kept. */
  lang: Language;
}

export const DEFAULT_PREFS: Prefs = { theme: "light", tint: "green", size: "m", calm: false, lang: "en" };

const oneOf = <T extends string>(list: readonly T[], value: unknown, fallback: T): T => list.find((item) => item === value) ?? fallback;

/** Builds the preferences from what storage holds; anything unreadable falls back to the default. */
export function parsePrefs(theme: string | null, raw: string | null): Prefs {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (typeof parsed === "object" && parsed !== null) stored = parsed as Record<string, unknown>;
  } catch {
    // A damaged value is ignored.
  }
  return {
    theme: oneOf(THEMES, theme, DEFAULT_PREFS.theme),
    tint: oneOf(TINTS, stored.tint, DEFAULT_PREFS.tint),
    size: oneOf(TEXT_SIZES, stored.size, DEFAULT_PREFS.size),
    calm: stored.calm === true,
    lang: oneOf(LANGUAGE_IDS, stored.lang, DEFAULT_PREFS.lang),
  };
}

export const isDark = (theme: Theme, systemDark: boolean) => (theme === "system" ? systemDark : theme === "dark");

const DARK_QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();
// Holds the choice for the page when storage is refused.
let fallback: Prefs | null = null;
let cache: { key: string; value: Prefs } | null = null;

export function readPrefs(): Prefs {
  if (fallback) return fallback;
  let theme: string | null = null;
  let raw: string | null = null;
  try {
    theme = localStorage.getItem(THEME_KEY);
    raw = localStorage.getItem(PREFS_KEY);
  } catch {
    // Storage refused: defaults.
  }
  const key = `${theme}|${raw}`;
  if (cache?.key !== key) cache = { key, value: parsePrefs(theme, raw) };
  return cache.value;
}

/** Puts the preferences on <html>; every `V2Root` mirrors them onto itself. */
export function applyPrefs(prefs: Prefs = readPrefs()) {
  const html = document.documentElement;
  html.classList.toggle("dark", isDark(prefs.theme, window.matchMedia(DARK_QUERY).matches));
  html.dataset.tint = prefs.tint;
  html.dataset.size = prefs.size;
  html.dataset.motion = prefs.calm ? "off" : "on";
}

const emit = () => {
  for (const listener of listeners) listener();
};

export function writePrefs(patch: Partial<Prefs>) {
  const next = { ...readPrefs(), ...patch };
  try {
    localStorage.setItem(THEME_KEY, next.theme);
    localStorage.setItem(PREFS_KEY, JSON.stringify({ tint: next.tint, size: next.size, calm: next.calm, lang: next.lang }));
    fallback = null;
  } catch {
    fallback = next;
  }
  const apply = () => {
    applyPrefs(next);
    emit();
  };
  const html = document.documentElement;
  const looks =
    html.classList.contains("dark") !== isDark(next.theme, window.matchMedia(DARK_QUERY).matches) ||
    html.dataset.tint !== next.tint ||
    html.dataset.size !== next.size;
  // A change of look cross-fades, unless motion is reduced.
  if (looks && !next.calm && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && document.startViewTransition) {
    document.startViewTransition(apply);
  } else {
    apply();
  }
}

/** Follows the system theme and the choices made in another tab. Mounted by `V2Root`. */
export function watchPrefs(): () => void {
  const refresh = () => {
    applyPrefs();
    emit();
  };
  const media = window.matchMedia(DARK_QUERY);
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_KEY || event.key === PREFS_KEY) refresh();
  };
  media.addEventListener("change", refresh);
  window.addEventListener("storage", onStorage);
  return () => {
    media.removeEventListener("change", refresh);
    window.removeEventListener("storage", onStorage);
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const usePrefs = (): Prefs => useSyncExternalStore(subscribe, readPrefs, () => DEFAULT_PREFS);

/** Whether the panel is currently dark (the system theme resolved). */
export const useIsDark = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      const off = subscribe(listener);
      const media = window.matchMedia(DARK_QUERY);
      media.addEventListener("change", listener);
      return () => {
        off();
        media.removeEventListener("change", listener);
      };
    },
    () => isDark(readPrefs().theme, window.matchMedia(DARK_QUERY).matches),
    () => isDark(DEFAULT_PREFS.theme, true),
  );
