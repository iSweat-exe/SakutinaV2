import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const SCRIPT = resolve(import.meta.dir, "../../.github/scripts/changed-areas.sh");

const run = (cwd: string, ...command: string[]) => {
  const result = Bun.spawnSync(command, {
    cwd,
    env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" },
  });

  if (result.exitCode !== 0) {
    throw new Error(`${command.join(" ")} : ${result.stderr.toString()}`);
  }

  return result.stdout.toString().trim();
};

function areasOfChange(files: readonly string[]): Record<string, boolean> {
  const repo = mkdtempSync(join(tmpdir(), "areas-"));

  run(repo, "git", "init", "-q");
  writeFileSync(join(repo, "README.md"), "départ");
  run(repo, "git", "add", "-A");
  run(repo, "git", "commit", "-q", "-m", "départ");
  const base = run(repo, "git", "rev-parse", "HEAD");

  for (const file of files) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), "changé");
  }

  run(repo, "git", "add", "-A");
  run(repo, "git", "commit", "-q", "-m", "changement");

  const lines = run(repo, "bash", SCRIPT, base, "HEAD").split("\n");

  return Object.fromEntries(lines.map((line) => [line.split("=")[0]!, line.endsWith("=true")]));
}

const only = (...zones: string[]) =>
  Object.fromEntries(["native", "bot", "docker", "panel", "activity", "tools"].map((zone) => [zone, zones.includes(zone)]));

test("un changement du bot ne lance ni le natif ni le panneau", () => {
  expect(areasOfChange(["apps/bot/src/x.ts"])).toEqual(only("bot", "docker", "tools"));
});

test("un changement du panneau ne lance ni le bot, ni le natif, ni l'image Docker", () => {
  expect(areasOfChange(["apps/panel/src/x.ts"])).toEqual(only("panel", "tools"));
});

test("l'interface de l'Activity ne lance ni le bot ni le panneau, mais l'image Docker qui l'embarque", () => {
  expect(areasOfChange(["apps/activity/src/x.tsx"])).toEqual(only("activity", "docker", "tools"));
});

test("le protocole de l'Activity concerne les deux côtés du contrat", () => {
  expect(areasOfChange(["packages/activity-protocol/src/index.ts"])).toEqual(only("bot", "activity", "docker"));
});

test("le code natif lance le natif, le bot (qui le charge) et l'image Docker, pas l'inventaire", () => {
  expect(areasOfChange(["packages/native/src/lib.rs"])).toEqual(only("native", "bot", "docker"));
});

test("le format de design d'embeds lance le bot, le panneau (qui l'importent) et l'image Docker", () => {
  expect(areasOfChange(["packages/embed-design/src/design.ts"])).toEqual(only("bot", "docker", "panel"));
});

test("une modification des outils ne lance que les outils", () => {
  expect(areasOfChange(["tools/new.ts"])).toEqual(only("tools"));
});

test("la documentation ne lance que le contrôle de l'inventaire", () => {
  expect(areasOfChange(["docs/architecture.md"])).toEqual(only("tools"));
});

test("un fichier hors zone (README, CLAUDE.md) ne lance rien", () => {
  expect(areasOfChange(["CLAUDE.md"])).toEqual(only());
});

test("une dépendance ou le workflow lui-même lance tout ce qui en dépend", () => {
  expect(areasOfChange(["bun.lock"])).toEqual(only("bot", "docker", "panel", "activity", "tools"));
  expect(areasOfChange([".github/workflows/ci.yml"])).toEqual(only("native", "bot", "docker", "panel", "activity", "tools"));
});

test("sans base lisible (premier push, historique réécrit), tout est vérifié", () => {
  const repo = mkdtempSync(join(tmpdir(), "areas-"));

  run(repo, "git", "init", "-q");
  writeFileSync(join(repo, "a"), "a");
  run(repo, "git", "add", "-A");
  run(repo, "git", "commit", "-q", "-m", "a");

  for (const base of ["", "0000000000000000000000000000000000000000", "1234567890123456789012345678901234567890"]) {
    const lines = run(repo, "bash", SCRIPT, base, "HEAD").split("\n");

    expect(lines.every((line) => line.endsWith("=true"))).toBe(true);
    expect(lines).toHaveLength(6);
  }
});
