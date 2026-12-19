import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";

import { DESIGN_VERSION } from "@sakutina/embed-design";

import { createEmbedLibrary } from "@/app/embed-library.ts";
import { EmbedDesignError } from "@/domain/images/embed-library.ts";

function folder(): string {
  const directory = mkdtempSync(join(tmpdir(), "embeds-"));
  mkdirSync(join(directory, "media"));

  return `${directory}/`;
}

const design = (name: string, asset?: string) => ({
  version: DESIGN_VERSION,
  name,
  width: 100,
  height: 50,
  background: asset ? { kind: "asset", asset } : { kind: "color", color: "#101010" },
  layers: [],
});

test("loads a design with its media and caches it", async () => {
  const directory = folder();
  writeFileSync(join(directory, "card.json"), JSON.stringify(design("card", "bg.png")));
  writeFileSync(join(directory, "media/bg.png"), new Uint8Array([1, 2, 3]));
  const library = createEmbedLibrary({ directory, revalidate: false });
  const first = await library.load("card");

  expect([...first.media["bg.png"]!]).toEqual([1, 2, 3]);
  writeFileSync(join(directory, "card.json"), JSON.stringify({ ...design("card"), width: 300 }));
  expect((await library.load("card")).design.width).toBe(100);
});

test("with revalidation a changed file is read again", async () => {
  const directory = folder();
  const file = join(directory, "card.json");
  writeFileSync(file, JSON.stringify(design("card")));
  const library = createEmbedLibrary({ directory, revalidate: true });

  expect((await library.load("card")).design.width).toBe(100);
  writeFileSync(file, JSON.stringify({ ...design("card"), width: 300 }));
  utimesSync(file, new Date(), new Date(Date.now() + 5_000));
  expect((await library.load("card")).design.width).toBe(300);
});

test("refuses unsafe names, missing files, invalid designs and a name that differs from the file", async () => {
  const directory = folder();
  writeFileSync(join(directory, "bad.json"), JSON.stringify({ ...design("bad"), width: 1 }));
  writeFileSync(join(directory, "other.json"), JSON.stringify(design("different")));
  const library = createEmbedLibrary({ directory, revalidate: false });

  for (const name of ["../etc/passwd", "missing", "bad", "other"]) {
    expect(library.load(name)).rejects.toBeInstanceOf(EmbedDesignError);
  }
});
