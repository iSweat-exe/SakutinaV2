/** Catégories de `/nsfw` ; chacune dit quelles sources la servent. */
export const NSFW_CATEGORIES = ["neko", "waifu"] as const;
export type NsfwCategory = (typeof NSFW_CATEGORIES)[number];

export type NsfwImage = Readonly<{ url: string; source: "nekobot" | "nekos.moe" | "nekosia" }>;

/** Ce que la commande appelle ; les tests le remplacent. `null` : aucune source n'a répondu. */
export type NsfwImageProvider = (category: NsfwCategory) => Promise<NsfwImage | null>;

const NEKOBOT = "https://nekobot.xyz";
const NEKOS_MOE = "https://nekos.moe";
const NEKOSIA = "https://api.nekosia.cat/api/v1";
const TIMEOUT_MS = 3_000;

/** nekobot's own names for what we call neko and waifu. */
const NEKOBOT_TYPE: Readonly<Record<NsfwCategory, string>> = { neko: "hneko", waifu: "hentai" };

// nekos.moe tags that point at minors: such an image is dropped. nekobot sends no tags, so it cannot be filtered.
const FORBIDDEN_TAGS = new Set(["loli", "shota", "young girl", "young-girl", "child", "kid", "minor", "toddler"]);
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

// Nekosia refuses `rating=explicit` (its API only allows safe and suggestive), so this source is suggestive, never explicit.
async function fromNekosia(baseUrl: string): Promise<NsfwImage | null> {
  const body = await getJson(`${baseUrl}/images/catgirl?rating=suggestive&count=1`);
  const tags = Array.isArray(body?.tags) ? body.tags : [];

  if (!body || tags.some((tag) => typeof tag === "string" && FORBIDDEN_TAGS.has(tag.toLowerCase()))) {
    return null;
  }

  const image = body.image as { original?: { url?: unknown }; compressed?: { url?: unknown } } | undefined;
  const candidates = [image?.original?.url, image?.compressed?.url];
  const url = candidates.find((value): value is string => typeof value === "string" && value.startsWith("https://"));

  return url ? { url, source: "nekosia" } : null;
}

type Sources = Readonly<{ nekobot?: string; nekosMoe?: string; nekosia?: string; random?: () => number }>;

/**
 * Une image NSFW au hasard. `neko` vient de nekobot, nekos.moe ou Nekosia (la source de départ est tirée au sort, les
 * autres servent de secours) ; `waifu` de nekobot seul. Ces API sont publiques et sans clé ; la commande, elle, n'est
 * ouverte que dans les salons soumis à une limite d'âge d'un serveur qui l'a activée.
 */
export async function randomNsfwImage(category: NsfwCategory, sources: Sources = {}): Promise<NsfwImage | null> {
  const nekobot = () => fromNekobot(category, sources.nekobot ?? NEKOBOT);

  if (category === "waifu") {
    return nekobot();
  }

  const all = [nekobot, () => fromNekosMoe(sources.nekosMoe ?? NEKOS_MOE), () => fromNekosia(sources.nekosia ?? NEKOSIA)];
  const start = Math.min(all.length - 1, Math.floor((sources.random ?? Math.random)() * all.length));

  for (const fetchSource of [...all.slice(start), ...all.slice(0, start)]) {
    const image = await fetchSource();

    if (image) {
      return image;
    }
  }

  return null;
}
