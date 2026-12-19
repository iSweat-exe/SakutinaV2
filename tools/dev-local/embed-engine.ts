import { renderDesign, valuesWith } from "../lib/embed-render.ts";

const MAX_BODY = 512 * 1024;

type RenderRequest = Readonly<{ design?: unknown; text?: Record<string, string>; ratios?: Record<string, number> }>;

/**
 * The editor's "real engine" preview: the panel cannot load the Rust addon (Next bundles it away and Vercel has none), so
 * `bun run dev:local` runs this small server beside it. Listens on localhost only; the panel's route checks the developer.
 */
export function startEmbedEngine(port: number) {
  return Bun.serve({
    port,
    hostname: "127.0.0.1",
    async fetch(request) {
      const url = new URL(request.url);

      if (url.pathname === "/health") {
        return Response.json({ ok: true });
      }

      if (url.pathname !== "/render" || request.method !== "POST") {
        return new Response("Not found", { status: 404 });
      }

      const text = await request.text();

      if (text.length > MAX_BODY) {
        return Response.json({ error: "Request too large." }, { status: 413 });
      }

      let body: RenderRequest;

      try {
        body = JSON.parse(text) as RenderRequest;
      } catch {
        return Response.json({ error: "Invalid JSON." }, { status: 400 });
      }

      const outcome = await renderDesign(body.design, valuesWith({ text: body.text, ratios: body.ratios }));

      if (!outcome.ok) {
        return Response.json({ error: outcome.errors.join("; ") }, { status: 422 });
      }

      const { rendered } = outcome;

      return new Response(Buffer.from(rendered.bytes), {
        headers: { "Content-Type": `image/${rendered.format}`, "X-Embed-Warnings": JSON.stringify(rendered.warnings) },
      });
    },
  });
}
