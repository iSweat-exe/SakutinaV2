import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseFontMetadata, type CatalogueRow } from "./google-fonts-metadata.ts";

export const CATALOGUE_FILE = new URL("../../packages/embed-design/src/google-fonts.json", import.meta.url);

async function git(directory: string, ...args: string[]): Promise<void> {
  const process = Bun.spawn(["git", ...args], { cwd: directory, stdout: "ignore", stderr: "pipe" });
  const [code, error] = await Promise.all([process.exited, new Response(process.stderr).text()]);

  if (code !== 0) {
    throw new Error(`git ${args[0]} failed: ${error.trim()}`);
  }
}

/** Serialized one family per line so a refresh produces a readable diff. */
export function serializeCatalogue(rows: readonly CatalogueRow[], updated: string): string {
  return `{"updated":${JSON.stringify(updated)},"fonts":[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]}\n`;
}

/**
 * Rebuilds `google-fonts.json` from the `METADATA.pb` files of github.com/google/fonts (a blobless sparse clone: a few MB,
 * only the metadata files are downloaded). Font files are never stored: the bot downloads the ones it draws on demand.
 */
export async function updateCatalogue(): Promise<number> {
  const work = await mkdtemp(join(tmpdir(), "google-fonts-"));

  try {
    const repository = join(work, "fonts");

    await git(work, "clone", "--depth", "1", "--filter=blob:none", "--no-checkout", "https://github.com/google/fonts", repository);
    await git(repository, "sparse-checkout", "set", "--no-cone", "/ofl/*/METADATA.pb", "/apache/*/METADATA.pb", "/ufl/*/METADATA.pb");
    await git(repository, "checkout");

    const rows = new Map<string, CatalogueRow>();

    for (const license of ["ofl", "apache", "ufl"]) {
      for (const folder of await readdir(join(repository, license)).catch(() => [])) {
        const text = await readFile(join(repository, license, folder, "METADATA.pb"), "utf8").catch(() => "");
        const row = parseFontMetadata(text);

        if (row) {
          rows.set(row[0], row);
        }
      }
    }

    const sorted = [...rows.values()].sort((a, b) => a[0].localeCompare(b[0], "en"));

    await writeFile(CATALOGUE_FILE, serializeCatalogue(sorted, new Date().toISOString().slice(0, 10)));

    return sorted.length;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
