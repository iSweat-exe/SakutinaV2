import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { fontCssUrl, fontFamilyOf, fontKey, nearestWeight, type FontFiles, type FontRequest } from "@sakutina/embed-design";

import type { FontLoader } from "@/domain/images/font-loader.ts";
import { logger } from "@/shared/logger.ts";

/** Default disk cache, next to the bot (ignored by git); `FONT_CACHE_DIR` overrides it. */
export const DEFAULT_FONT_CACHE = fileURLToPath(new URL("../../.cache/fonts/", import.meta.url));

/** The minimal `fetch` the loader needs, so tests can pass a fake. */
export type FontFetch = (
  url: string,
  init: Readonly<{ signal: AbortSignal; headers: Readonly<Record<string, string>> }>,
) => Promise<Response>;

export type FontLoaderOptions = Readonly<{
  directory?: string;
  fetch?: FontFetch;
  /** Downloads running at once, across all renders. */
  maxConcurrentDownloads?: number;
  timeoutMs?: number;
  /** A larger font file is refused (the engine refuses it too). */
  maxFileBytes?: number;
  /** Disk cache bounds; the least recently used files are deleted beyond either. */
  maxCacheFiles?: number;
  maxCacheBytes?: number;
  /** How long a failed font is not retried. */
  failureTtlMs?: number;
  now?: () => number;
}>;

/** An old Safari: Google Fonts answers it with a plain TrueType file instead of the WOFF2 modern browsers get. */
const TTF_USER_AGENT =
  "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1";
const FILE_URL = /^https:\/\/fonts\.gstatic\.com\/[A-Za-z0-9/_.-]+\.ttf$/;
const MAX_CSS_BYTES = 64 * 1024;
const MAX_FAILURES_KEPT = 256;
const MEMORY_ENTRIES = 16;

/** TrueType (0x00010000, `true`) or OpenType with CFF outlines (`OTTO`): the formats the engine can read. */
export function isFontFile(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) {
    return false;
  }

  const tag = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);

  return tag === "\u0000\u0001\u0000\u0000" || tag === "true" || tag === "OTTO";
}

/** Reads a response body with a size cap; `null` when it is larger. */
async function readLimited(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length"));

  if (!response.ok || !response.body || (Number.isFinite(declared) && declared > maxBytes)) {
    return null;
  }

  const chunks: Uint8Array[] = [];
  let received = 0;

  for await (const chunk of response.body) {
    received += chunk.byteLength;

    if (received > maxBytes) {
      return null;
    }

    chunks.push(chunk);
  }

  const bytes = new Uint8Array(received);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes;
}

function cacheFileName(request: FontRequest): string {
  return `${request.family.toLowerCase().replaceAll(" ", "-")}-${request.weight}${request.italic ? "i" : ""}.ttf`;
}

/**
 * Resolves (family, weight, italic) to a TTF: memory, then the disk cache, then Google Fonts (CSS API, then the file on
 * fonts.gstatic.com), with a timeout, a size cap, a check that the file really is a font, one download per font at a time
 * and a bounded number of downloads at once. The disk cache is bounded too (least recently used files go first). A failure
 * is remembered briefly and never thrown: the caller draws with the bundled font.
 */
export function createFontLoader(options: FontLoaderOptions = {}): FontLoader {
  const directory = options.directory ?? DEFAULT_FONT_CACHE;
  const download = options.fetch ?? ((url, init) => fetch(url, init));
  const maxConcurrent = options.maxConcurrentDownloads ?? 3;
  const timeoutMs = options.timeoutMs ?? 8_000;
  const maxFileBytes = options.maxFileBytes ?? 2 * 1024 * 1024;
  const maxFiles = options.maxCacheFiles ?? 300;
  const maxBytes = options.maxCacheBytes ?? 128 * 1024 * 1024;
  const failureTtlMs = options.failureTtlMs ?? 5 * 60_000;
  const now = options.now ?? Date.now;

  const memory = new Map<string, Uint8Array>();
  const inflight = new Map<string, Promise<Uint8Array | null>>();
  const failedAt = new Map<string, number>();
  const waiting: (() => void)[] = [];
  let running = 0;
  let pruning: Promise<void> = Promise.resolve();

  const remember = (key: string, bytes: Uint8Array): void => {
    memory.delete(key);
    memory.set(key, bytes);

    if (memory.size > MEMORY_ENTRIES) {
      memory.delete(memory.keys().next().value as string);
    }
  };

  const fail = (key: string, reason: string): null => {
    failedAt.delete(key);
    failedAt.set(key, now());

    if (failedAt.size > MAX_FAILURES_KEPT) {
      failedAt.delete(failedAt.keys().next().value as string);
    }

    logger.warn("Font unavailable, using the bundled font", { font: key, reason });

    return null;
  };

  /** Runs `work` once fewer than `maxConcurrent` downloads are active; a finishing download hands its place to the next waiter. */
  async function slot<T>(work: () => Promise<T>): Promise<T> {
    if (running >= maxConcurrent) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      running += 1;
    }

    try {
      return await work();
    } finally {
      const next = waiting.shift();

      if (next) {
        next();
      } else {
        running -= 1;
      }
    }
  }

  async function prune(): Promise<void> {
    const entries = await Promise.all(
      (await readdir(directory).catch(() => []))
        .filter((name) => name.endsWith(".ttf"))
        .map(async (name) => ({ name, info: await stat(`${directory}${name}`).catch(() => null) })),
    );
    const files = entries
      .flatMap(({ name, info }) => (info ? [{ name, size: info.size, used: info.mtimeMs }] : []))
      .sort((a, b) => a.used - b.used);
    let total = files.reduce((sum, file) => sum + file.size, 0);
    let count = files.length;

    for (const file of files) {
      if (count <= maxFiles && total <= maxBytes) {
        break;
      }

      await rm(`${directory}${file.name}`, { force: true });
      count -= 1;
      total -= file.size;
    }
  }

  async function fetchFont(request: FontRequest): Promise<Uint8Array | null> {
    const signal = AbortSignal.timeout(timeoutMs);
    const css = await download(fontCssUrl(request), { signal, headers: { "user-agent": TTF_USER_AGENT } });
    const cssBytes = await readLimited(css, MAX_CSS_BYTES);
    const url = cssBytes ? /url\(([^)]+)\)/.exec(new TextDecoder().decode(cssBytes))?.[1]?.replaceAll(/['"]/g, "") : undefined;

    if (!url || !FILE_URL.test(url)) {
      return null;
    }

    return readLimited(await download(url, { signal, headers: {} }), maxFileBytes);
  }

  async function obtain(request: FontRequest, key: string): Promise<Uint8Array | null> {
    const path = `${directory}${cacheFileName(request)}`;
    const cached = await readFile(path).then(
      (buffer) => new Uint8Array(buffer),
      () => null,
    );

    if (cached && isFontFile(cached)) {
      const used = new Date();

      await utimes(path, used, used).catch(() => undefined);

      return cached;
    }

    const failed = failedAt.get(key);

    if (failed !== undefined && now() - failed < failureTtlMs) {
      return null;
    }

    try {
      const bytes = await slot(() => fetchFont(request));

      if (!bytes || !isFontFile(bytes)) {
        return fail(key, bytes ? "not a font file" : "download refused or too large");
      }

      await mkdir(directory, { recursive: true });
      // Write then rename so a crash never leaves a half-written font that the next render would trust.
      const temporary = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;

      await writeFile(temporary, bytes);
      await rename(temporary, path);
      pruning = pruning.then(prune).catch(() => undefined);

      return bytes;
    } catch (error) {
      return fail(key, error instanceof Error ? error.message : String(error));
    }
  }

  async function loadOne(requested: FontRequest): Promise<readonly [string, Uint8Array | null]> {
    const family = fontFamilyOf(requested.family);
    const requestKey = fontKey(requested);

    if (!family) {
      return [requestKey, null];
    }

    const italic = requested.italic && family.italicWeights.length > 0;
    const request: FontRequest = { family: family.name, weight: nearestWeight(family, requested.weight, italic), italic };
    const key = fontKey(request);
    const held = memory.get(key);

    if (held) {
      remember(key, held);

      return [requestKey, held];
    }

    let pending = inflight.get(key);

    if (!pending) {
      pending = obtain(request, key).finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }

    const bytes = await pending;

    if (bytes) {
      remember(key, bytes);
    }

    return [requestKey, bytes];
  }

  return {
    async load(requests) {
      const found: Record<string, Uint8Array | undefined> = {};

      for (const [key, bytes] of await Promise.all(requests.map(loadOne))) {
        if (bytes) {
          found[key] = bytes;
        }
      }

      return found satisfies FontFiles;
    },
  };
}
