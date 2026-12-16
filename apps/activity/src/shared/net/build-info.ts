export type BuildInfo = Readonly<{ version: string | null; commit: string | null }>;

/** `vX.Y.Z · abc1234`; only what the server knows, `dev` when it does not answer (local development). */
export function buildLabel(info: BuildInfo | null): string {
  if (!info?.version) return "dev";

  return info.commit ? `v${info.version} · ${info.commit}` : `v${info.version}`;
}

/** The server tells which release is running: the interface is served by the same bot, so the two always match. */
export async function fetchBuildInfo(): Promise<BuildInfo | null> {
  try {
    const response = await fetch("/api/activity/version");

    if (!response.ok) return null;

    const body = (await response.json()) as { version?: unknown; commit?: unknown };

    return {
      version: typeof body.version === "string" ? body.version : null,
      commit: typeof body.commit === "string" ? body.commit : null,
    };
  } catch {
    return null;
  }
}
