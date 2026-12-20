import { cache } from "react";

const APPLICATION_ID = /^\d{5,25}$/;

/** The icon of a Discord application (a game), or null. Public endpoint, no token; cached a day by the fetch cache. */
const iconOf = cache(async (applicationId: string): Promise<string | null> => {
  if (!APPLICATION_ID.test(applicationId)) {
    return null;
  }

  try {
    const response = await fetch(`https://discord.com/api/v10/applications/${applicationId}/rpc`, {
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(3_000),
    });

    if (!response.ok) {
      return null;
    }

    const body: unknown = await response.json();
    const icon = typeof body === "object" && body !== null && "icon" in body ? body.icon : null;

    return typeof icon === "string" && /^[a-f0-9_]+$/i.test(icon)
      ? `https://cdn.discordapp.com/app-icons/${applicationId}/${icon}.png?size=64`
      : null;
  } catch {
    return null;
  }
});

/** Icons for several applications at once, keyed by application id (missing ones are absent). */
export async function applicationIcons(ids: ReadonlyArray<string | null>): Promise<ReadonlyMap<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  const entries = await Promise.all(unique.map(async (id) => [id, await iconOf(id)] as const));

  return new Map(entries.flatMap(([id, url]) => (url ? [[id, url] as const] : [])));
}
