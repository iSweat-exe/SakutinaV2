import { useCallback, useState } from "react";

/**
 * The player's settings. Each one is declared once here (`SETTINGS`): the Réglages screen draws whatever is listed, so a
 * new setting is one entry plus the code that reads it. They live in this browser only, like the cosmetics.
 */
export type SettingDef =
  | Readonly<{ id: "volume"; kind: "range"; label: string; hint: string; min: number; max: number; step: number; fallback: number; unit: string; soon?: boolean }>
  | Readonly<{ id: "language"; kind: "choice"; label: string; hint: string; fallback: string; options: readonly Readonly<{ value: string; label: string; soon?: boolean }>[]; soon?: boolean }>;

export const SETTINGS: readonly SettingDef[] = [
  { id: "volume", kind: "range", label: "Volume sonore", hint: "Réglé d'avance : les sons de l'Activity arrivent bientôt.", min: 0, max: 100, step: 5, fallback: 70, unit: "%", soon: true },
  {
    id: "language",
    kind: "choice",
    label: "Langue",
    hint: "L'Activity est en français pour l'instant.",
    fallback: "fr",
    options: [
      { value: "fr", label: "Français" },
      { value: "en", label: "English", soon: true },
    ],
  },
];

export type SettingValues = Readonly<{ volume: number; language: string }>;

const DEFAULTS: SettingValues = { volume: 70, language: "fr" };
const STORAGE_KEY = "sakutina.settings";

function load(): SettingValues {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<SettingValues>;
    const volume = typeof stored.volume === "number" && stored.volume >= 0 && stored.volume <= 100 ? Math.round(stored.volume) : DEFAULTS.volume;
    const language = SETTINGS.flatMap((setting) => (setting.id === "language" ? setting.options : [])).some((option) => option.value === stored.language && !option.soon) ? stored.language! : DEFAULTS.language;

    return { volume, language };
  } catch {
    return DEFAULTS;
  }
}

export function useSettings(): Readonly<{ values: SettingValues; set: <K extends keyof SettingValues>(id: K, value: SettingValues[K]) => void }> {
  const [values, setValues] = useState<SettingValues>(load);

  const set = useCallback(<K extends keyof SettingValues>(id: K, value: SettingValues[K]) => {
    setValues((current) => {
      const next = { ...current, [id]: value };

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage can be blocked inside the iframe: the choice then only lasts for this session.
      }

      return next;
    });
  }, []);

  return { values, set };
}
