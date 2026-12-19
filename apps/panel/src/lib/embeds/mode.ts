/**
 * Where the editor can save. The deployed panel (Vercel) has a read-only disk and no native engine, so there the editor
 * works on files the developer imports and exports. `bun run dev:local` sets `EMBED_EDITOR_LOCAL=1` (and the engine URL)
 * and runs `next dev`: only then are the repository's `apps/bot/assets/embeds/` files read and written directly.
 */
export type EmbedMode = "local" | "export";

export function embedMode(): EmbedMode {
  return process.env.NODE_ENV === "development" && process.env.EMBED_EDITOR_LOCAL === "1" ? "local" : "export";
}

/** Address of the local engine server (`tools/dev-local/embed-engine.ts`); only in local mode. */
export function engineUrl(): string | null {
  return embedMode() === "local" ? (process.env.EMBED_ENGINE_URL ?? null) : null;
}
