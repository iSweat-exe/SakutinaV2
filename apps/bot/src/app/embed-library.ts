import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { assetsOf, parseDesign, type EmbedDesign, type MediaFiles } from "@sakutina/embed-design";

import { EmbedDesignError, type EmbedLibrary, type LoadedEmbed } from "@/domain/images/embed-library.ts";

/** Where the designs live: `apps/bot/assets/embeds/<name>.json`, media in `media/`. Edited by the panel's /dev/embeds page. */
export const EMBEDS_DIRECTORY = fileURLToPath(new URL("../../assets/embeds/", import.meta.url));

const NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** Reads the media files a design references; a missing file is simply absent (the render then skips that layer). */
export async function readMedia(directory: string, design: EmbedDesign): Promise<MediaFiles> {
  const media: Record<string, Uint8Array | undefined> = {};

  await Promise.all(
    assetsOf(design).map(async (asset) => {
      media[asset] = await readFile(`${directory}media/${asset}`).then(
        (buffer) => new Uint8Array(buffer),
        () => undefined,
      );
    }),
  );

  return media;
}

type Cached = Readonly<{ loaded: LoadedEmbed; stamps: ReadonlyMap<string, number> }>;

/**
 * Reads designs from disk, validates them and keeps them in memory. With `revalidate` (development) a changed file is
 * picked up on the next render; in production the files cannot change under a running process, so the cache is final.
 */
export function createEmbedLibrary(options: Readonly<{ directory?: string; revalidate: boolean }>): EmbedLibrary {
  const directory = options.directory ?? EMBEDS_DIRECTORY;
  const cache = new Map<string, Cached>();

  const stampsOf = async (files: readonly string[]): Promise<ReadonlyMap<string, number>> =>
    new Map(await Promise.all(files.map(async (file) => [file, (await stat(file).catch(() => null))?.mtimeMs ?? 0] as const)));

  const unchanged = async (cached: Cached): Promise<boolean> => {
    const now = await stampsOf([...cached.stamps.keys()]);

    return [...cached.stamps].every(([file, stamp]) => now.get(file) === stamp);
  };

  async function read(name: string): Promise<Cached> {
    const file = `${directory}${name}.json`;
    const text = await readFile(file, "utf8").catch(() => null);

    if (text === null) {
      throw new EmbedDesignError(name, ["no such design"]);
    }

    const parsed = parseDesign(JSON.parse(text) as unknown);

    if (!parsed.ok) {
      throw new EmbedDesignError(name, parsed.errors);
    }

    if (parsed.design.name !== name) {
      throw new EmbedDesignError(name, [`the file is named "${name}" but the design says "${parsed.design.name}"`]);
    }

    const media: Record<string, Uint8Array | undefined> = {};
    const mediaFiles = assetsOf(parsed.design).map((asset) => [asset, `${directory}media/${asset}`] as const);

    await Promise.all(
      mediaFiles.map(async ([asset, path]) => {
        media[asset] = await readFile(path).then(
          (buffer) => new Uint8Array(buffer),
          () => undefined,
        );
      }),
    );

    return {
      loaded: { design: parsed.design, media: media as MediaFiles },
      stamps: await stampsOf([file, ...mediaFiles.map(([, path]) => path)]),
    };
  }

  return {
    async load(name) {
      if (!NAME.test(name)) {
        throw new EmbedDesignError(name, ["invalid design name"]);
      }

      const cached = cache.get(name);

      if (cached && (!options.revalidate || (await unchanged(cached)))) {
        return cached.loaded;
      }

      const fresh = await read(name);
      cache.set(name, fresh);

      return fresh.loaded;
    },
  };
}
