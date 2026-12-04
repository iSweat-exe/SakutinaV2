const API = "https://nekos.best/api/v2";
const TIMEOUT_MS = 3_000;

export type NekosGif = Readonly<{ url: string; animeName?: string }>;

type NekosResponse = Readonly<{ results?: ReadonlyArray<Readonly<{ url?: unknown; anime_name?: unknown }>> }>;

/**
 * Un GIF de réaction (« hug », « kiss »…) pris au hasard sur nekos.best : API publique, sans clé, contenu sans danger.
 * Renvoie `null` au moindre problème (réseau, délai de 3 s, statut, réponse inattendue, adresse qui n'est pas https) :
 * l'appelant a toujours un GIF de secours.
 */
export async function randomNekosGif(category: string, baseUrl: string = API): Promise<NekosGif | null> {
  try {
    const response = await fetch(`${baseUrl}/${encodeURIComponent(category)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });

    if (!response.ok) {
      return null;
    }

    const first = ((await response.json()) as NekosResponse).results?.[0];

    if (typeof first?.url !== "string" || !first.url.startsWith("https://")) {
      return null;
    }

    return typeof first.anime_name === "string" && first.anime_name
      ? { url: first.url, animeName: first.anime_name.slice(0, 100) }
      : { url: first.url };
  } catch {
    return null;
  }
}
