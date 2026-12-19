#!/usr/bin/env bun
/**
 * `bun run embed render <nom> [--out fichier]` : dessine un design d'`apps/bot/assets/embeds/` avec le vrai moteur Rust et des
 * valeurs d'exemple (le catalogue de `@sakutina/embed-design`). Sert à vérifier un design sans lancer le bot ni le panneau.
 *
 *   bun run embed render profile-card                  écrit profile-card.png (ou .gif) dans le dossier courant
 *   bun run embed render profile-card --out /tmp/a.png
 *   bun run embed list                                 liste les designs
 *   bun run embed variables                            liste les variables disponibles
 *   bun run embed fonts-update                         rafraîchit le catalogue Google Fonts (packages/embed-design/src/google-fonts.json)
 */
import { readdir, readFile, writeFile } from "node:fs/promises";

import { VARIABLES } from "../packages/embed-design/src/index.ts";
import { EMBEDS_DIRECTORY } from "../apps/bot/src/app/embed-library.ts";
import { parseArgs, stringOption } from "./lib/args.ts";
import { renderDesign, valuesWith } from "./lib/embed-render.ts";
import { updateCatalogue } from "./lib/google-fonts-update.ts";
import { fail, ok } from "./lib/term.ts";

const args = parseArgs(Bun.argv.slice(2));
const [command, name] = args.positional;

if (command === "list") {
  const files = (await readdir(EMBEDS_DIRECTORY)).filter((file) => file.endsWith(".json"));

  console.log(files.map((file) => file.slice(0, -5)).join("\n"));
} else if (command === "variables") {
  for (const variable of VARIABLES) {
    console.log(`${variable.name.padEnd(28)} ${variable.type.padEnd(7)} ${variable.label}`);
  }
} else if (command === "fonts-update") {
  console.log(ok(`${await updateCatalogue()} familles écrites dans packages/embed-design/src/google-fonts.json`));
} else if (command === "render" && name) {
  const raw: unknown = await readFile(`${EMBEDS_DIRECTORY}${name}.json`, "utf8").then(
    (text) => JSON.parse(text) as unknown,
    () => null,
  );
  const outcome = await renderDesign(raw, valuesWith());

  if (!outcome.ok) {
    console.error(fail(`${name} : ${outcome.errors.join("\n  ")}`));
    process.exit(1);
  }

  const out = stringOption(args, "out") ?? outcome.rendered.fileName;

  await writeFile(out, outcome.rendered.bytes);
  console.log(ok(`${out} (${outcome.rendered.format.toUpperCase()}, ${outcome.rendered.bytes.byteLength} octets)`));

  for (const warning of outcome.rendered.warnings) {
    console.warn(`  ! ${warning}`);
  }
} else {
  console.error("Usage : bun run embed render <nom> [--out fichier] | list | variables | fonts-update");
  process.exit(1);
}
