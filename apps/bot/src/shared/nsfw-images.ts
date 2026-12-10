/** Catégories de `/nsfw` ; chacune dit quelles sources la servent. */
export const NSFW_CATEGORIES = ["neko", "waifu"] as const;
export type NsfwCategory = (typeof NSFW_CATEGORIES)[number];

export type NsfwImage = Readonly<{ url: string; source: "waifu.pics" | "nekosia" }>;

/** Ce que la commande appelle ; les tests le remplacent. `null` : aucune source n'a répondu. */
export type NsfwImageProvider = (category: NsfwCategory) => Promise<NsfwImage | null>;

const WAIFU_PICS = "https://api.waifu.pics";
const NEKOSIA = "https://api.nekosia.cat/api/v1";
const TIMEOUT_MS = 3_000;

// Nekosia tags that point at minors: such an image is dropped even though we ask for an adult-only subset.
const FORBIDDEN_TAGS = new Set(["loli", "shota", "young-girl", "child", "kid", "minor"]);

type Json = Record<string, unknown>;

async function getJson(url: string): Promise<Json | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });

    if (!response.ok) {
      return null;
    }

    const body: unknown = await response.json();

    return typeof body === "object" && body !== null ? (body as Json) : null;
  } catch {
    return null;
  }
}

const httpsUrl = (value: unknown): string | null => (typeof value === "string" && value.startsWith("https://") ? value : null);

async function fromWaifuPics(category: NsfwCategory, baseUrl: string): Promise<NsfwImage | null> {
  const url = httpsUrl((await getJson(`${baseUrl}/nsfw/${category}`))?.url);

  return url ? { url, source: "waifu.pics" } : null;
}

async function fromNekosia(baseUrl: string): Promise<NsfwImage | null> {
  const body = await getJson(`${baseUrl}/images/catgirl?rating=explicit&count=1`);
  const tags = Array.isArray(body?.tags) ? body.tags : [];

  if (!body || tags.some((tag) => typeof tag === "string" && FORBIDDEN_TAGS.has(tag.toLowerCase()))) {
    return null;
  }

  const image = body.image as { original?: { url?: unknown }; compressed?: { url?: unknown } } | undefined;
  const url = httpsUrl(image?.original?.url) ?? httpsUrl(image?.compressed?.url);

  return url ? { url, source: "nekosia" } : null;
}

type Sources = Readonly<{ waifuPics?: string; nekosia?: string; random?: () => number }>;

/**
 * Une image NSFW au hasard. `neko` vient de waifu.pics ou de Nekosia (tirée au sort, l'autre sert de secours) ;
 * `waifu` de waifu.pics seul. Ces API sont publiques et sans clé ; la commande, elle, n'est ouverte que dans les salons
 * soumis à une limite d'âge d'un serveur qui l'a activée.
 */
export async function randomNsfwImage(category: NsfwCategory, sources: Sources = {}): Promise<NsfwImage | null> {
  const waifuPics = () => fromWaifuPics(category, sources.waifuPics ?? WAIFU_PICS);

  if (category === "waifu") {
    return waifuPics();
  }

  const nekosia = () => fromNekosia(sources.nekosia ?? NEKOSIA);
  const [first, second] = (sources.random ?? Math.random)() < 0.5 ? [waifuPics, nekosia] : [nekosia, waifuPics];

  return (await first()) ?? (await second());
}
