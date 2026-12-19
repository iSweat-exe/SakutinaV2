import "server-only";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ASSET_PATTERN, NAME_PATTERN, assetsOf, parseDesign, type EmbedDesign } from "@sakutina/embed-design";

import { getDeveloperAccess } from "@/lib/panel-db/developer/developer";
import { embedMode } from "./mode";

/** Files of a design are small; the engine reads GIFs up to 4 MB, so a picture may not be larger. */
export const MAX_MEDIA_BYTES = 4 * 1024 * 1024;
export const MAX_DESIGN_BYTES = 256 * 1024;

export type MediaInfo = Readonly<{ file: string; bytes: number }>;
export type DesignSummary = Readonly<{ name: string; width: number; height: number; layers: number; updatedAt: string; problems: number }>;

/** `apps/bot/assets/embeds`, resolved from the panel's working directory (apps/panel) unless `EMBEDS_DIR` says otherwise. */
function directory(): string {
  return process.env.EMBEDS_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), "..", "bot", "assets", "embeds");
}

const mediaDirectory = () => path.join(directory(), "media");

/**
 * Every route of the editor starts here: the caller must be a bot developer (the layout's gate does not protect route
 * handlers) and the panel must be running locally. Returns the refusal to send, or `null`.
 */
export async function refuseUnlessLocalDeveloper(): Promise<Response | null> {
  if (embedMode() !== "local") {
    return Response.json({ error: "The editor can only write files when the panel runs locally (bun run dev:local)." }, { status: 403 });
  }

  const access = await getDeveloperAccess();

  return access.state === "granted" ? null : Response.json({ error: "Developers only." }, { status: 404 });
}

/** True for `.png`, `.jpg`, `.webp` and `.gif` bytes: the extension must match what the file really is. */
export function sniffMedia(file: string, bytes: Uint8Array): boolean {
  const extension = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
  const starts = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);

  switch (extension) {
    case "png":
      return starts(0x89, 0x50, 0x4e, 0x47);
    case "jpg":
    case "jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "gif":
      return starts(0x47, 0x49, 0x46, 0x38);
    case "webp":
      return starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    default:
      return false;
  }
}

export const contentTypeOf = (file: string): string => {
  const extension = file.slice(file.lastIndexOf(".") + 1).toLowerCase();

  return extension === "jpg" || extension === "jpeg" ? "image/jpeg" : `image/${extension}`;
};

const isSafeName = (name: string) => NAME_PATTERN.test(name);
const isSafeFile = (file: string) => ASSET_PATTERN.test(file) && !file.includes("..");

async function atomicWrite(file: string, data: string | Uint8Array): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;

  await writeFile(temporary, data);
  await rename(temporary, file);
}

export async function listDesigns(): Promise<readonly DesignSummary[]> {
  const files = (await readdir(directory()).catch(() => [])).filter((file) => file.endsWith(".json"));
  const summaries = await Promise.all(
    files.map(async (file): Promise<DesignSummary | null> => {
      const full = path.join(directory(), file);
      const [text, info] = await Promise.all([readFile(full, "utf8").catch(() => null), stat(full).catch(() => null)]);
      const parsed = parseDesign(text === null ? null : safeJson(text));

      if (!text || !info) {
        return null;
      }

      return parsed.ok
        ? {
            name: parsed.design.name,
            width: parsed.design.width,
            height: parsed.design.height,
            layers: parsed.design.layers.length,
            updatedAt: info.mtime.toISOString(),
            problems: 0,
          }
        : { name: file.slice(0, -5), width: 0, height: 0, layers: 0, updatedAt: info.mtime.toISOString(), problems: parsed.errors.length };
    }),
  );

  return summaries.filter((summary): summary is DesignSummary => summary !== null).sort((a, b) => a.name.localeCompare(b.name));
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export type ReadResult = Readonly<{ ok: true; design: EmbedDesign }> | Readonly<{ ok: false; status: number; errors: readonly string[] }>;

export async function readDesign(name: string): Promise<ReadResult> {
  if (!isSafeName(name)) {
    return { ok: false, status: 400, errors: ["Invalid design name."] };
  }

  const text = await readFile(path.join(directory(), `${name}.json`), "utf8").catch(() => null);

  if (text === null) {
    return { ok: false, status: 404, errors: ["No such design."] };
  }

  const parsed = parseDesign(safeJson(text));

  return parsed.ok ? parsed : { ok: false, status: 422, errors: parsed.errors };
}

/** Validates strictly, then writes `name.json` pretty-printed so the Git diff of a design is readable. */
export async function writeDesign(name: string, raw: unknown): Promise<ReadResult> {
  const parsed = parseDesign(raw);

  if (!isSafeName(name) || !parsed.ok || parsed.design.name !== name) {
    return { ok: false, status: 422, errors: parsed.ok ? ["The design name must match the file name."] : parsed.errors };
  }

  const text = `${JSON.stringify(parsed.design, null, 2)}\n`;

  if (text.length > MAX_DESIGN_BYTES) {
    return { ok: false, status: 413, errors: ["The design file is too large."] };
  }

  await atomicWrite(path.join(directory(), `${name}.json`), text);

  return parsed;
}

export async function deleteDesign(name: string): Promise<boolean> {
  if (!isSafeName(name)) {
    return false;
  }

  await rm(path.join(directory(), `${name}.json`), { force: true });

  return true;
}

export async function listMedia(): Promise<readonly MediaInfo[]> {
  const files = (await readdir(mediaDirectory()).catch(() => [])).filter(isSafeFile);
  const infos = await Promise.all(
    files.map(async (file) => ({ file, bytes: (await stat(path.join(mediaDirectory(), file)).catch(() => null))?.size ?? 0 })),
  );

  return infos.sort((a, b) => a.file.localeCompare(b.file));
}

export async function readMedia(file: string): Promise<Uint8Array | null> {
  return isSafeFile(file)
    ? await readFile(path.join(mediaDirectory(), file)).then(
        (buffer) => new Uint8Array(buffer),
        () => null,
      )
    : null;
}

export type WriteMediaResult = Readonly<{ ok: true; file: string }> | Readonly<{ ok: false; status: number; error: string }>;

export async function writeMedia(file: string, bytes: Uint8Array): Promise<WriteMediaResult> {
  if (!isSafeFile(file)) {
    return { ok: false, status: 422, error: "Use a simple file name (letters, digits, . _ -) ending in .png, .jpg, .webp or .gif." };
  }

  if (bytes.byteLength === 0 || bytes.byteLength > MAX_MEDIA_BYTES) {
    return { ok: false, status: 413, error: `A picture must be between 1 byte and ${MAX_MEDIA_BYTES / 1024 / 1024} MB.` };
  }

  if (!sniffMedia(file, bytes)) {
    return { ok: false, status: 422, error: "The file content does not match its extension." };
  }

  await atomicWrite(path.join(mediaDirectory(), file), bytes);

  return { ok: true, file };
}

/** Names of the designs that use a media file, so deleting a used picture can be refused. */
export async function designsUsing(file: string): Promise<readonly string[]> {
  const summaries = await listDesigns();
  const used: string[] = [];

  for (const { name } of summaries) {
    const read = await readDesign(name);

    if (read.ok && assetsOf(read.design).includes(file)) {
      used.push(name);
    }
  }

  return used;
}

export async function deleteMedia(file: string): Promise<boolean> {
  if (!isSafeFile(file)) {
    return false;
  }

  await rm(path.join(mediaDirectory(), file), { force: true });

  return true;
}
