/** Catégories de `/nsfw` ; chacune dit quelles sources la servent. */
export const NSFW_CATEGORIES = ["neko", "waifu"] as const;
export type NsfwCategory = (typeof NSFW_CATEGORIES)[number];

export type NsfwImage = Readonly<{ url: string; source: "nekobot" | "nekos.moe" }>;

/** Ce que la commande appelle ; les tests le remplacent. `null` : aucune source n'a répondu. */
export type NsfwImageProvider = (category: NsfwCategory) => Promise<NsfwImage | null>;

const NEKOBOT = "https://nekobot.xyz";
const NEKOS_MOE = "https://nekos.moe";
const TIMEOUT_MS = 3_000;

/** nekobot's own names for what we call neko and waifu. */
const NEKOBOT_TYPE: Readonly<Record<NsfwCategory, string>> = { neko: "hneko", waifu: "hentai" };

// nekos.moe tags that point at minors: such an image is dropped. nekobot sends no tags, so it cannot be filtered.
const FORBIDDEN_TAGS = new Set(["loli", "shota", "young girl", "child", "kid", "minor", "toddler"]);
const IMAGE_ID = /^[A-Za-z0-9_-]{1,32}$/;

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

async function fromNekobot(category: NsfwCategory, baseUrl: string): Promise<NsfwImage | null> {
  const body = await getJson(`${baseUrl}/api/image?type=${NEKOBOT_TYPE[category]}`);
  const url = body?.success === true && typeof body.message === "string" && body.message.startsWith("https://") ? body.message : null;

  return url ? { url, source: "nekobot" } : null;
}

async function fromNekosMoe(baseUrl: string): Promise<NsfwImage | null> {
  const body = await getJson(`${baseUrl}/api/v1/random/image?nsfw=true`);
  const image = Array.isArray(body?.images) ? (body.images[0] as Json | undefined) : undefined;
  const tags = Array.isArray(image?.tags) ? image.tags : [];

  if (
    !image ||
    image.nsfw !== true ||
    typeof image.id !== "string" ||
    !IMAGE_ID.test(image.id) ||
    tags.some((tag) => typeof tag === "string" && FORBIDDEN_TAGS.has(tag.toLowerCase()))
  ) {
    return null;
  }

  return { url: `${baseUrl}/image/${image.id}`, source: "nekos.moe" };
}

type Sources = Readonly<{ nekobot?: string; nekosMoe?: string; random?: () => number }>;

/**
 * Une image NSFW au hasard. `neko` vient de nekobot ou de nekos.moe (tirée au sort, l'autre sert de secours) ;
 * `waifu` de nekobot seul. Ces API sont publiques et sans clé ; la commande, elle, n'est ouverte que dans les salons
 * soumis à une limite d'âge d'un serveur qui l'a activée.
 */
export async function randomNsfwImage(category: NsfwCategory, sources: Sources = {}): Promise<NsfwImage | null> {
  const nekobot = () => fromNekobot(category, sources.nekobot ?? NEKOBOT);

  if (category === "waifu") {
    return nekobot();
  }

  const moe = () => fromNekosMoe(sources.nekosMoe ?? NEKOS_MOE);
  const [first, second] = (sources.random ?? Math.random)() < 0.5 ? [nekobot, moe] : [moe, nekobot];

  return (await first()) ?? (await second());
}
