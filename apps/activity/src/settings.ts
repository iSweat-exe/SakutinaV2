import { useCallback, useState } from "react";

/**
 * The player's settings, kept in this browser only (the server stores none), like the cosmetics. A new setting is a
 * field here, its default, and the control on the Réglages screen. The sound levels are saved ahead of the sounds
 * themselves: nothing plays yet, but the values will be there the day it does.
 */
export type SettingValues = Readonly<{
  /** Levels go from 0 to 10 (the ten segments of the screen). */
  master: number;
  music: number;
  fx: number;
  mutedMaster: boolean;
  mutedMusic: boolean;
  mutedFx: boolean;
  shake: boolean;
  confetti: boolean;
  reduceMotion: boolean;
}>;

export const DEFAULT_SETTINGS: SettingValues = { master: 8, music: 6, fx: 9, mutedMaster: false, mutedMusic: false, mutedFx: false, shake: true, confetti: true, reduceMotion: false };

const STORAGE_KEY = "sakutina.settings";

function load(): SettingValues {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    const values: Record<string, unknown> = { ...DEFAULT_SETTINGS };

    for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
      const value = stored[key];

      // A level outside 0..10 or a wrong type (storage edited by hand, an older layout) falls back to the default.
      if (typeof fallback === "number" ? typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 10 : typeof value === typeof fallback) values[key] = value;
    }

    return values as SettingValues;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** The volume the sounds will use: master × category, 0 when either is muted. */
export const effectiveVolume = (values: SettingValues, category: "music" | "fx"): number => {
  const master = values.mutedMaster ? 0 : values.master;
  const level = category === "music" ? (values.mutedMusic ? 0 : values.music) : values.mutedFx ? 0 : values.fx;

  return (master / 10) * (level / 10);
};

export type Settings = Readonly<{ values: SettingValues; update: (patch: Partial<SettingValues>) => void; reset: () => void }>;

export function useSettings(): Settings {
  const [values, setValues] = useState<SettingValues>(load);

  const store = (next: SettingValues) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage can be blocked inside the iframe: the choice then only lasts for this session.
    }

    return next;
  };

  const update = useCallback((patch: Partial<SettingValues>) => setValues((current) => store({ ...current, ...patch })), []);
  const reset = useCallback(() => setValues(store(DEFAULT_SETTINGS)), []);

  return { values, update, reset };
}
