import type { NextRequest } from "next/server";
import { engineUrl } from "@/lib/embeds/mode";
import { refuseUnlessLocalDeveloper } from "@/lib/embeds/server";

const MAX_BODY = 512 * 1024;
const ENGINE_TIMEOUT_MS = 20_000;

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

  try {
    const response = await fetch(`${engine}/render`, {
      method: "POST",
      body,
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
