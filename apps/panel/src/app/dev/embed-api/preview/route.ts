import type { NextRequest } from "next/server";
import { engineUrl } from "@/lib/embeds/mode";
import { safeImageUrls } from "@/lib/embeds/sample-data";
import { refuseUnlessLocalDeveloper } from "@/lib/embeds/server";

const MAX_BODY = 512 * 1024;
const ENGINE_TIMEOUT_MS = 20_000;
const PICTURE_TIMEOUT_MS = 4_000;
const PICTURE_MAX_BYTES = 2 * 1024 * 1024;

/** Downloads a Discord CDN picture for the engine (which cannot reach the network); `null` when it is slow, large or missing. */
async function download(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(PICTURE_TIMEOUT_MS), redirect: "error" });
    const bytes = response.ok ? new Uint8Array(await response.arrayBuffer()) : null;

    return bytes && bytes.byteLength <= PICTURE_MAX_BYTES ? Buffer.from(bytes).toString("base64") : null;
  } catch {
    return null;
  }
}

/**
 * Draws a design with the real Rust engine. The panel never loads the native addon (it is not part of its bundle and
 * Vercel has none): the local engine server (`bun run dev:local`) does, and this route only forwards the request.
 */
export async function POST(request: NextRequest) {
  const refusal = await refuseUnlessLocalDeveloper();
  const engine = engineUrl();

  if (refusal) {
    return refusal;
  }

  if (!engine) {
    return Response.json({ error: "The engine server is not running (start the panel with bun run dev:local)." }, { status: 503 });
  }

  const body = await request.text();

  if (body.length > MAX_BODY) {
    return Response.json({ error: "Request too large." }, { status: 413 });
  }

  // The editor sends Discord CDN URLs of the previewed profile's pictures; the panel fetches them (only that host) and hands
  // the engine their bytes.
  let forwarded = body;

  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    const urls = safeImageUrls(parsed.images);
    const pictures = await Promise.all(Object.entries(urls).map(async ([name, url]) => [name, await download(url)] as const));

    forwarded = JSON.stringify({ ...parsed, images: Object.fromEntries(pictures.filter(([, data]) => data !== null)) });
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  try {
    const response = await fetch(`${engine}/render`, {
      method: "POST",
      body: forwarded,
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(ENGINE_TIMEOUT_MS),
    });

    if (!response.ok) {
      return new Response(await response.text(), { status: response.status, headers: { "Content-Type": "application/json" } });
    }

    return new Response(await response.arrayBuffer(), {
      headers: {
        "Content-Type": response.headers.get("Content-Type") ?? "image/png",
        "Cache-Control": "no-store",
        "X-Embed-Warnings": response.headers.get("X-Embed-Warnings") ?? "[]",
      },
    });
  } catch {
    return Response.json({ error: "The engine server did not answer." }, { status: 502 });
  }
}
