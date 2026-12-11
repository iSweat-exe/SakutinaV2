import { ShopError } from "@/domain/shop/shop-error.ts";
import { BOOST_TARGETS, ITEM_KINDS, type BoostTarget, type ItemEffect, type ItemKind, type ShopItem } from "@/domain/shop/shop-types.ts";

/** Limites du catalogue. Les mêmes que celles de la base (migration 0023) et des fonctions du panneau. */
export const LIMITS = {
  nameMax: 60,
  descriptionMax: 300,
  iconMax: 16,
  urlMax: 300,
  categoryMax: 40,
  priceMax: 1_000_000_000,
  requiredDaysMax: 3650,
  /** Durée d'un effet : de une minute à un an. */
  durationMin: 60,
  durationMax: 31_536_000,
  boostPercentMax: 1000,
} as const;

/** Les champs d'un article tels que les saisit un administrateur ; `normalizeItem` en fait un article valide. */
export type ItemDraft = Readonly<{
  name: string;
  description?: string | null;
  icon?: string | null;
  imageUrl?: string | null;
  categoryId?: string | null;
  kind: ItemKind;
  price: number;
  effect?: ItemEffect;
  stock?: number | null;
  maxPerMember?: number | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
  requiredRoleId?: string | null;
  requiredDays?: number | null;
  requiredItemId?: string | null;
  transferable?: boolean;
  sellable?: boolean;
  active?: boolean;
  position?: number;
}>;

const invalid = (reason: string): ShopError => new ShopError("invalid_item", { reason });

function inRange(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

const text = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();

  return trimmed ? trimmed : null;
};

/** Vérifie un effet : sa forme, ses bornes. */
export function validateEffect(effect: ItemEffect): ItemEffect {
  switch (effect.type) {
    case "none":
    case "work_reset":
      return { type: effect.type };
    case "role":
      if (!effect.roleId || !/^\d{5,25}$/.test(effect.roleId)) {
        throw invalid("role");
      }

      if (effect.durationSeconds !== null && !inRange(effect.durationSeconds, LIMITS.durationMin, LIMITS.durationMax)) {
        throw invalid("duration");
      }

      return { type: "role", roleId: effect.roleId, durationSeconds: effect.durationSeconds };
    case "boost": {
      const targets = BOOST_TARGETS.filter((target) => effect.targets.includes(target));

      if (targets.length === 0) {
        throw invalid("targets");
      }

      if (!inRange(effect.percent, 101, LIMITS.boostPercentMax)) {
        throw invalid("percent");
      }

      if (!inRange(effect.durationSeconds, LIMITS.durationMin, LIMITS.durationMax)) {
        throw invalid("duration");
      }

      return {
        type: "boost",
        targets: targets as readonly BoostTarget[],
        percent: effect.percent,
        durationSeconds: effect.durationSeconds,
      };
    }
    case "money":
      if (!inRange(effect.min, 1, LIMITS.priceMax) || !inRange(effect.max, effect.min, LIMITS.priceMax)) {
        throw invalid("money");
      }

      return { type: "money", min: effect.min, max: effect.max };
    case "tax_shield":
      if (!inRange(effect.durationSeconds, LIMITS.durationMin, LIMITS.durationMax)) {
        throw invalid("duration");
      }

      return { type: "tax_shield", durationSeconds: effect.durationSeconds };
  }
}

/** L'effet qui convient à ce type d'article. */
function assertEffectFits(kind: ItemKind, effect: ItemEffect): void {
  const fits =
    kind === "role"
      ? effect.type === "role"
      : kind === "boost"
        ? effect.type === "boost"
        : kind === "object"
          ? effect.type === "none"
          : effect.type !== "none";

  if (!fits) {
    throw invalid("effect");
  }
}

/**
 * Fait un article valide d'un brouillon : bornes, durées, effet cohérent avec le type. Un rôle ou un boost s'applique à
 * l'achat (jamais dans l'inventaire) : il n'est ni revendable ni transférable.
 */
export function normalizeItem(guildId: string, id: string, draft: ItemDraft, now: Date, previous?: ShopItem): ShopItem {
  const name = text(draft.name);
  const description = text(draft.description) ?? "";
  const icon = text(draft.icon);
  const imageUrl = text(draft.imageUrl);

  if (!ITEM_KINDS.includes(draft.kind)) {
    throw invalid("kind");
  }

  if (!name || name.length > LIMITS.nameMax) {
    throw invalid("name");
  }

  if (description.length > LIMITS.descriptionMax) {
    throw invalid("description");
  }

  if (icon && icon.length > LIMITS.iconMax) {
    throw invalid("icon");
  }

  if (imageUrl && (imageUrl.length > LIMITS.urlMax || !imageUrl.startsWith("https://"))) {
    throw invalid("image");
  }

  if (!inRange(draft.price, 1, LIMITS.priceMax)) {
    throw invalid("price");
  }

  const stock = draft.stock ?? null;
  const maxPerMember = draft.maxPerMember ?? null;
  const requiredDays = draft.requiredDays ?? null;
  const availableFrom = draft.availableFrom ?? null;
  const availableUntil = draft.availableUntil ?? null;

  if (stock !== null && !inRange(stock, 0, 1_000_000)) {
    throw invalid("stock");
  }

  if (maxPerMember !== null && !inRange(maxPerMember, 1, 1_000_000)) {
    throw invalid("max_per_member");
  }

  if (requiredDays !== null && !inRange(requiredDays, 1, LIMITS.requiredDaysMax)) {
    throw invalid("required_days");
  }

  if (availableFrom && availableUntil && availableFrom >= availableUntil) {
    throw invalid("window");
  }

  const effect = validateEffect(draft.effect ?? { type: "none" });
  assertEffectFits(draft.kind, effect);

  const stackable = draft.kind === "object" || draft.kind === "consumable";
  const requiredRoleId = text(draft.requiredRoleId);

  if (requiredRoleId && !/^\d{5,25}$/.test(requiredRoleId)) {
    throw invalid("required_role");
  }

  return {
    id,
    guildId,
    categoryId: draft.categoryId ?? null,
    name,
    description,
    icon,
    imageUrl,
    kind: draft.kind,
    price: draft.price,
    effect,
    stock,
    maxPerMember,
    availableFrom,
    availableUntil,
    requiredRoleId,
    requiredDays,
    requiredItemId: draft.requiredItemId && draft.requiredItemId !== id ? draft.requiredItemId : null,
    transferable: stackable && (draft.transferable ?? false),
    sellable: stackable && (draft.sellable ?? false),
    active: draft.active ?? true,
    archivedAt: previous?.archivedAt ?? null,
    position: draft.position ?? previous?.position ?? 0,
    createdAt: previous?.createdAt ?? now,
  };
}

/** Durée lisible en secondes → texte français court (« 7 j », « 2 h 30 », « 45 min »). */
export function formatDuration(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);

  if (days > 0) {
    return hours > 0 ? `${days} j ${hours} h` : `${days} j`;
  }

  if (hours > 0) {
    return minutes > 0 ? `${hours} h ${String(minutes).padStart(2, "0")}` : `${hours} h`;
  }

  return `${Math.max(minutes, 1)} min`;
}

/** « 7d », « 12h », « 30m » (ou une combinaison : « 1d12h ») → secondes ; `null` si le texte n'est pas une durée. */
export function parseDuration(input: string): number | null {
  const match = /^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?$/i.exec(input.trim());

  if (!match || (!match[1] && !match[2] && !match[3])) {
    return null;
  }

  return Number(match[1] ?? 0) * 86_400 + Number(match[2] ?? 0) * 3_600 + Number(match[3] ?? 0) * 60;
}
