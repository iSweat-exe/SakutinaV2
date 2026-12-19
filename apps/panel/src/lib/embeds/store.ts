import { ASSET_PATTERN, NAME_PATTERN, parseDesign, type EmbedDesign } from "@sakutina/embed-design";

import type { EmbedMode } from "./mode";

/** Where designs and media live as the editor sees them: the repository through the dev routes, or this browser. */
export type DesignInfo = Readonly<{
  name: string;
  width: number;
  height: number;
  layers: number;
  updatedAt: string | null;
  problems: number;
}>;
export type MediaItem = Readonly<{ file: string; bytes: number; url: string }>;

export type Outcome<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; errors: readonly string[] }>;

export interface EmbedStore {
  readonly mode: EmbedMode;
  listDesigns(): Promise<Outcome<readonly DesignInfo[]>>;
  loadDesign(name: string): Promise<Outcome<EmbedDesign>>;
  saveDesign(design: EmbedDesign): Promise<Outcome<EmbedDesign>>;
  deleteDesign(name: string): Promise<Outcome<null>>;
  listMedia(): Promise<Outcome<readonly MediaItem[]>>;
  /** Stores a picture under a free name derived from `file.name` and returns the name used. */
  uploadMedia(file: File): Promise<Outcome<string>>;
  deleteMedia(file: string): Promise<Outcome<null>>;
  mediaUrl(file: string): string | null;
  /** The bytes of a media file, for export. */
  mediaBlob(file: string): Promise<Blob | null>;
}

const ok = <T>(value: T): Outcome<T> => ({ ok: true, value });
const failure = (...errors: string[]): Outcome<never> => ({ ok: false, errors });

/** A safe media file name from whatever the user's file is called; `taken` names get `-2`, `-3`… */
export function mediaNameFor(original: string, taken: ReadonlySet<string>): string | null {
  const dot = original.lastIndexOf(".");
  const extension = (dot === -1 ? "" : original.slice(dot + 1)).toLowerCase().replace("jpeg", "jpg");
  const stem =
    (dot === -1 ? original : original.slice(0, dot))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "image";

  for (let n = 1; n < 1000; n += 1) {
    const candidate = `${stem}${n === 1 ? "" : `-${n}`}.${extension}`;

    if (!ASSET_PATTERN.test(candidate)) {
      return null;
    }

    if (!taken.has(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function json<T>(response: Response): Promise<Outcome<T>> {
  const body = (await response.json().catch(() => null)) as { errors?: string[]; error?: string } | null;

  if (!response.ok) {
    return failure(...(body?.errors ?? [body?.error ?? `Request failed (${response.status}).`]));
  }

  return ok(body as T);
}

/** Local mode: the dev routes read and write `apps/bot/assets/embeds/` in the repository. */
export function remoteStore(): EmbedStore {
  const base = "/dev/embed-api";
  // Bumped on every media write so the browser does not show a replaced picture from its cache.
  let stamp = Date.now();

  return {
    mode: "local",
    async listDesigns() {
      const result = await json<{ designs: Array<Omit<DesignInfo, never>> }>(await fetch(`${base}/designs`));

      return result.ok ? ok(result.value.designs) : result;
    },
    async loadDesign(name) {
      const result = await json<{ design: unknown }>(await fetch(`${base}/designs/${encodeURIComponent(name)}`));

      if (!result.ok) {
        return result;
      }

      const parsed = parseDesign(result.value.design);

      return parsed.ok ? ok(parsed.design) : failure(...parsed.errors);
    },
    async saveDesign(design) {
      const result = await json<{ design: EmbedDesign }>(
        await fetch(`${base}/designs/${encodeURIComponent(design.name)}`, { method: "PUT", body: JSON.stringify(design) }),
      );

      return result.ok ? ok(result.value.design) : result;
    },
    async deleteDesign(name) {
      const result = await json<unknown>(await fetch(`${base}/designs/${encodeURIComponent(name)}`, { method: "DELETE" }));

      return result.ok ? ok(null) : result;
    },
    async listMedia() {
      const result = await json<{ media: Array<{ file: string; bytes: number }> }>(await fetch(`${base}/media`));

      return result.ok
        ? ok(result.value.media.map((item) => ({ ...item, url: `${base}/media/${encodeURIComponent(item.file)}?v=${stamp}` })))
        : result;
    },
    async uploadMedia(file) {
      const existing = await json<{ media: Array<{ file: string }> }>(await fetch(`${base}/media`));
      const name = mediaNameFor(file.name, new Set(existing.ok ? existing.value.media.map((item) => item.file) : []));

      if (!name) {
        return failure("Use a .png, .jpg, .webp or .gif file.");
      }

      const form = new FormData();

      form.set("file", file);
      form.set("name", name);

      const result = await json<{ file: string }>(await fetch(`${base}/media`, { method: "POST", body: form }));
      stamp = Date.now();

      return result.ok ? ok(result.value.file) : result;
    },
    async deleteMedia(file) {
      const result = await json<unknown>(await fetch(`${base}/media/${encodeURIComponent(file)}`, { method: "DELETE" }));

      return result.ok ? ok(null) : result;
    },
    mediaUrl: (file) => `${base}/media/${encodeURIComponent(file)}?v=${stamp}`,
    async mediaBlob(file) {
      const response = await fetch(`${base}/media/${encodeURIComponent(file)}`);

      return response.ok ? response.blob() : null;
    },
  };
}

const DRAFTS_KEY = "sakutina.embed-drafts.v1";
/** Media of the import/export mode live in this tab only (a reload forgets them): the developer exports them with the design. */
const browserMedia = new Map<string, { blob: Blob; url: string }>();

function readDrafts(): Record<string, EmbedDesign> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "{}");
    const drafts: Record<string, EmbedDesign> = {};

    for (const [name, value] of Object.entries(typeof raw === "object" && raw !== null ? raw : {})) {
      const parsed = parseDesign(value);

      if (parsed.ok && parsed.design.name === name) {
        drafts[name] = parsed.design;
      }
    }

    return drafts;
  } catch {
    return {};
  }
}

/** Deployed panel: designs are drafts kept in this browser, imported from and exported to files. */
export function browserStore(): EmbedStore {
  const write = (drafts: Record<string, EmbedDesign>): Outcome<null> => {
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));

      return ok(null);
    } catch {
      return failure("This browser refused to store the draft (storage full?). Download the .json file instead.");
    }
  };

  return {
    mode: "export",
    async listDesigns() {
      return ok(
        Object.values(readDrafts()).map((design) => ({
          name: design.name,
          width: design.width,
          height: design.height,
          layers: design.layers.length,
          updatedAt: null,
          problems: 0,
        })),
      );
    },
    async loadDesign(name) {
      const design = readDrafts()[name];

      return design ? ok(design) : failure("No draft with this name in this browser. Import its .json file from the list.");
    },
    async saveDesign(design) {
      if (!NAME_PATTERN.test(design.name)) {
        return failure("Invalid design name.");
      }

      const written = write({ ...readDrafts(), [design.name]: design });

      return written.ok ? ok(design) : written;
    },
    async deleteDesign(name) {
      return write(Object.fromEntries(Object.entries(readDrafts()).filter(([draft]) => draft !== name)));
    },
    async listMedia() {
      return ok([...browserMedia].map(([file, { blob, url }]) => ({ file, bytes: blob.size, url })));
    },
    async uploadMedia(file) {
      const name = mediaNameFor(file.name, new Set(browserMedia.keys()));

      if (!name) {
        return failure("Use a .png, .jpg, .webp or .gif file.");
      }

      if (file.size > 4 * 1024 * 1024) {
        return failure("A picture must be at most 4 MB.");
      }

      browserMedia.set(name, { blob: file, url: URL.createObjectURL(file) });

      return ok(name);
    },
    async deleteMedia(file) {
      const entry = browserMedia.get(file);

      if (entry) {
        URL.revokeObjectURL(entry.url);
        browserMedia.delete(file);
      }

      return ok(null);
    },
    mediaUrl: (file) => browserMedia.get(file)?.url ?? null,
    async mediaBlob(file) {
      return browserMedia.get(file)?.blob ?? null;
    },
  };
}

export const storeFor = (mode: EmbedMode): EmbedStore => (mode === "local" ? remoteStore() : browserStore());

/** Triggers a browser download of `blob`. */
export function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export const designBlob = (design: EmbedDesign): Blob => new Blob([`${JSON.stringify(design, null, 2)}\n`], { type: "application/json" });
