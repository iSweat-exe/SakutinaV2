import { expect, test } from "bun:test";
import { Glob } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const files = [...new Glob("**/*.tsx").scanSync({ cwd: root })].filter((file) => !file.endsWith(".test.tsx"));
const sources = files.map((file) => ({ file, text: readFileSync(join(root, file), "utf8") }));

/** Static guard for the jitters `tools/jitter-audit.ts` measures in a browser; each rule names the bug it prevents. */
const RULES: ReadonlyArray<Readonly<{ name: string; pattern: RegExp }>> = [
  { name: "`transition-all` animates width/height/padding too: list the properties", pattern: /\btransition-all\b/ },
  {
    name: "movement on hover/active makes the hit area flee from the cursor",
    pattern: /(?:hover|active|group-hover|focus-visible):-?(?:translate-[xy]|scale)-/,
  },
  {
    name: "font weight must not change with state (the text changes width)",
    pattern: /(?:hover|active|aria-selected|aria-current|data-\[state=\w+\]):font-(?:medium|semibold|bold)/,
  },
];

for (const rule of RULES) {
  test(`no ${rule.name}`, () => {
    const hits = sources.filter(({ text }) => rule.pattern.test(text)).map(({ file }) => file);
    expect(hits).toEqual([]);
  });
}

test("Date-derived text always pins its time zone (no server/browser mismatch)", () => {
  const hits: string[] = [];
  for (const { file, text } of sources) {
    for (const match of text.matchAll(/new Date\([^)]*\)\.toLocale(?:Date|Time)?String\(([^)]*)\)/g)) {
      if (!match[1]?.includes("timeZone")) hits.push(`${file}: ${match[0].slice(0, 80)}`);
    }
  }
  expect(hits).toEqual([]);
});
