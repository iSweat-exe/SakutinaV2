import { describe, expect, test } from "bun:test";
import { PREFS_KEY, PREFS_SCRIPT, THEME_KEY } from "./prefs-script";
import { DEFAULT_PREFS, isDark, parsePrefs } from "./prefs";

/** Runs the pre-paint script against a fake document, as the browser would before React. */
function runScript(storage: Record<string, string>, systemDark: boolean) {
  const classes = new Set<string>();
  const dataset: Record<string, string> = {};
  const document = {
    documentElement: {
      dataset,
      classList: { toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name)) },
    },
  };
  const localStorage = { getItem: (key: string) => storage[key] ?? null };
  new Function("document", "localStorage", "matchMedia", PREFS_SCRIPT)(document, localStorage, () => ({ matches: systemDark }));
  return { dark: classes.has("dark"), ...dataset };
}

describe("appearance preferences", () => {
  test("defaults when nothing or garbage is stored", () => {
    expect(parsePrefs(null, null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("sepia", "not json")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs(null, '{"tint":"red","size":"xl","calm":"yes"}')).toEqual(DEFAULT_PREFS);
  });

  test("keeps a known language and ignores another", () => {
    expect(parsePrefs(null, '{"lang":"pt-BR"}').lang).toBe("pt-BR");
    expect(parsePrefs(null, '{"lang":"xx"}').lang).toBe("en");
  });

  test("the pre-paint script agrees with the parser", () => {
    const cases: ReadonlyArray<[string | null, string | null, boolean]> = [
      [null, null, false],
      ["light", '{"tint":"teal","size":"l","calm":true}', true],
      ["system", '{"tint":"amber","size":"s"}', true],
      ["system", "{", false],
      ["dark", '{"tint":"nope"}', false],
    ];
    for (const [theme, raw, systemDark] of cases) {
      const storage: Record<string, string> = {};
      if (theme !== null) storage[THEME_KEY] = theme;
      if (raw !== null) storage[PREFS_KEY] = raw;
      const prefs = parsePrefs(theme, raw);
      expect(runScript(storage, systemDark)).toEqual({
        dark: isDark(prefs.theme, systemDark),
        tint: prefs.tint,
        size: prefs.size,
        motion: prefs.calm ? "off" : "on",
      });
    }
  });
});
