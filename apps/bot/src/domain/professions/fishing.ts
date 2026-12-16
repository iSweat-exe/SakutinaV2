import { ProfessionError } from "@/domain/professions/profession-error.ts";
import { levelOf } from "@/domain/professions/profession-rules.ts";
import type {
  CastRow,
  ProfessionDefinition,
  ProfessionItem,
  ProfessionPlan,
  ProfessionState,
  Rarity,
} from "@/domain/professions/profession-types.ts";

export const FISHING_ID = "fishing";
export const BAIT_ID = "bait";

export type Fish = Readonly<{
  id: string;
  /** Prix de référence. */
  price: number;
  rarity: Rarity;
  /** Poids dans le tirage (pas un pourcentage : seuls les poissons du niveau du joueur comptent). */
  weight: number;
  minLevel: number;
  xp: number;
}>;

/**
 * Au prix de base, un pêcheur de niveau 1 tire environ 20 % de plus que le prix de l'appât, un pêcheur expérimenté
 * environ 65 % de plus ; un marché saturé fait tomber le prix de vente sous l'appât.
 */
export const FISH: readonly Fish[] = [
  { id: "carp", price: 9, rarity: "common", weight: 34, minLevel: 1, xp: 2 },
  { id: "roach", price: 7, rarity: "common", weight: 30, minLevel: 1, xp: 2 },
  { id: "perch", price: 16, rarity: "uncommon", weight: 14, minLevel: 1, xp: 4 },
  { id: "trout", price: 20, rarity: "uncommon", weight: 12, minLevel: 1, xp: 4 },
  { id: "pike", price: 36, rarity: "rare", weight: 6, minLevel: 3, xp: 8 },
  { id: "salmon", price: 46, rarity: "rare", weight: 3, minLevel: 3, xp: 8 },
  { id: "sturgeon", price: 90, rarity: "epic", weight: 0.9, minLevel: 6, xp: 18 },
  { id: "tuna", price: 115, rarity: "epic", weight: 0.5, minLevel: 6, xp: 18 },
  { id: "koi", price: 300, rarity: "legendary", weight: 0.1, minLevel: 10, xp: 50 },
];

export const fishOf = (id: string): Fish | undefined => FISH.find((fish) => fish.id === id);

const BAIT_PRICE = 9;

const items: readonly ProfessionItem[] = [
  { id: BAIT_ID, professionId: FISHING_ID, kind: "input", basePrice: BAIT_PRICE, rarity: "common", minLevel: 1 },
  ...FISH.map((fish): ProfessionItem => ({
    id: fish.id,
    professionId: FISHING_ID,
    kind: "product",
    basePrice: fish.price,
    rarity: fish.rarity,
    minLevel: 1,
  })),
];

export const FISHING: ProfessionDefinition = { id: FISHING_ID, unlockPrice: 400, items };

/* ---- Chronologie d'une pêche ---- */

/** Le poisson mord au hasard entre ces deux délais après le lancer. */
export const BITE_MIN_MS = 4_000;
export const BITE_MAX_MS = 14_000;
/** Temps dont le joueur dispose, une fois que ça mord, pour remonter la ligne. */
export const BITE_WINDOW_MS = 5_000;
/** Une réaction plus rapide que cela après la touche est inhumaine (le message n'a pas eu le temps d'être vu) : refusée. */
export const MIN_REACTION_MS = 150;
/** Délai de grâce sur la fenêtre : la latence de la passerelle ne coûte pas le poisson au joueur. */
export const REEL_GRACE_MS = 700;
/** Délai entre deux lancers d'un même joueur, à compter de la fin du précédent. */
export const CAST_COOLDOWN_MS = 8_000;
/** Une ligne dont le minuteur a disparu est reprise par le balayage : 20 s après la touche prévue, ou 10 s après la fin de la fenêtre. */
export const STALE_WAITING_AFTER_MS = 20_000;
export const STALE_BITING_AFTER_MS = 10_000;

/** Délai avant la touche, tiré au hasard dans [BITE_MIN_MS, BITE_MAX_MS]. */
export const biteDelay = (random: () => number): number => BITE_MIN_MS + Math.floor(random() * (BITE_MAX_MS - BITE_MIN_MS + 1));

/** Tire un poisson parmi ceux que le niveau permet. */
export function rollFish(level: number, random: () => number): Fish {
  const pool = FISH.filter((fish) => fish.minLevel <= level);
  const total = pool.reduce((sum, fish) => sum + fish.weight, 0);
  let roll = random() * total;

  for (const fish of pool) {
    roll -= fish.weight;

    if (roll < 0) {
      return fish;
    }
  }

  return pool[0]!;
}

const isActive = (cast: CastRow | null): cast is CastRow => cast !== null && (cast.state === "waiting" || cast.state === "biting");

function levelIn(state: ProfessionState): number {
  const xp = state.memberships.get(FISHING_ID);

  if (xp === undefined) {
    throw new ProfessionError("not_unlocked", { professionId: FISHING_ID });
  }

  return levelOf(xp);
}

export type CastResult = Readonly<{ biteAt: Date; baitLeft: number }>;

/** Lance la ligne : un appât est consommé, la touche est programmée. Une seule ligne à l'eau par joueur, avec un délai entre deux. */
export function planCast(now: Date, random: () => number) {
  return (state: ProfessionState): ProfessionPlan<CastResult> => {
    levelIn(state);

    const previous: CastRow | null = state.cast;

    if (previous !== null && (previous.state === "waiting" || previous.state === "biting")) {
      throw new ProfessionError("cast_active");
    }

    if (previous?.finishedAt) {
      const remainingMs = previous.finishedAt.getTime() + CAST_COOLDOWN_MS - now.getTime();

      if (remainingMs > 0) {
        throw new ProfessionError("cooldown", { remainingMs });
      }
    }

    const bait = state.inventory.get(BAIT_ID) ?? 0;

    if (bait <= 0) {
      throw new ProfessionError("no_bait", { itemId: BAIT_ID });
    }

    const biteAt = new Date(now.getTime() + biteDelay(random));

    return {
      writes: {
        inventory: [{ itemId: BAIT_ID, delta: -1 }],
        cast: { state: "waiting", channelId: null, messageId: null, startedAt: now, biteAt, expiresAt: null, finishedAt: null },
      },
      result: { biteAt, baitLeft: bait - 1 },
    };
  };
}

/** Retient où le message de la pêche est publié, pour retrouver la ligne depuis la réaction. */
export function planAttach(channelId: string, messageId: string) {
  return (state: ProfessionState): ProfessionPlan<boolean> => {
    const cast = state.cast;

    if (!isActive(cast)) {
      return { writes: {}, result: false };
    }

    return { writes: { cast: { ...cast, channelId, messageId } }, result: true };
  };
}

/** La touche : une ligne à l'eau devient « ça mord » et la fenêtre s'ouvre. `null` si la ligne n'est plus à l'eau. */
export function planBite(now: Date) {
  return (state: ProfessionState): ProfessionPlan<Date | null> => {
    if (state.cast?.state !== "waiting") {
      return { writes: {}, result: null };
    }

    const expiresAt = new Date(now.getTime() + BITE_WINDOW_MS);

    return { writes: { cast: { ...state.cast, state: "biting", expiresAt } }, result: expiresAt };
  };
}

export type ReelOutcome =
  | Readonly<{ kind: "none" }>
  /** Le joueur a réagi avant la touche : le poisson est parti, l'appât est perdu. */
  | Readonly<{ kind: "early" }>
  /** Réaction impossible pour un humain : le poisson n'est pas remonté. */
  | Readonly<{ kind: "too_fast" }>
  | Readonly<{ kind: "late" }>
  | Readonly<{ kind: "caught"; fish: Fish; xp: number; levelBefore: number; levelAfter: number }>;

/** Le joueur remonte la ligne (réaction ou bouton). */
export function planReel(now: Date, random: () => number) {
  return (state: ProfessionState): ProfessionPlan<ReelOutcome> => {
    const cast = state.cast;

    if (!isActive(cast)) {
      return { writes: {}, result: { kind: "none" } };
    }

    const finished = (next: "caught" | "escaped"): CastRow => ({ ...cast, state: next, finishedAt: now });

    if (cast.state === "waiting") {
      return { writes: { cast: finished("escaped") }, result: { kind: "early" } };
    }

    const expiresAt = cast.expiresAt ?? now;
    const bitAt = expiresAt.getTime() - BITE_WINDOW_MS;

    if (now.getTime() > expiresAt.getTime() + REEL_GRACE_MS) {
      return { writes: { cast: finished("escaped") }, result: { kind: "late" } };
    }

    if (now.getTime() - bitAt < MIN_REACTION_MS) {
      return { writes: { cast: finished("escaped") }, result: { kind: "too_fast" } };
    }

    const before = state.memberships.get(FISHING_ID) ?? 0;
    const fish = rollFish(levelOf(before), random);

    return {
      writes: {
        cast: finished("caught"),
        inventory: [{ itemId: fish.id, delta: 1 }],
        xp: [{ professionId: FISHING_ID, delta: fish.xp }],
      },
      result: { kind: "caught", fish, xp: fish.xp, levelBefore: levelOf(before), levelAfter: levelOf(before + fish.xp) },
    };
  };
}

/** La fenêtre (et sa grâce) est passée sans réaction : le poisson s'échappe. `false` si la ligne n'est pas (ou plus) en train de mordre. */
export function planExpire(now: Date) {
  return (state: ProfessionState): ProfessionPlan<boolean> => {
    const cast = state.cast;

    if (cast?.state !== "biting" || (cast.expiresAt && now.getTime() < cast.expiresAt.getTime() + REEL_GRACE_MS)) {
      return { writes: {}, result: false };
    }

    return { writes: { cast: { ...cast, state: "escaped", finishedAt: now } }, result: true };
  };
}

/** Ligne abandonnée (redémarrage, minuteur perdu) : l'appât est rendu, ce n'est pas la faute du joueur. */
export function planAbandon(now: Date) {
  return (state: ProfessionState): ProfessionPlan<boolean> => {
    if (!isActive(state.cast)) {
      return { writes: {}, result: false };
    }

    return {
      writes: { cast: { ...state.cast, state: "abandoned", finishedAt: now }, inventory: [{ itemId: BAIT_ID, delta: 1 }] },
      result: true,
    };
  };
}

/** Que faire d'une ligne dont le minuteur a été perdu : l'abandonner (la touche n'est jamais arrivée) ou la faire échapper (la fenêtre n'a jamais été refermée). */
export function staleKind(cast: CastRow, now: Date): "abandon" | "expire" | null {
  if (cast.state === "waiting" && now.getTime() - cast.biteAt.getTime() > STALE_WAITING_AFTER_MS) {
    return "abandon";
  }

  if (cast.state === "biting" && cast.expiresAt && now.getTime() - cast.expiresAt.getTime() > STALE_BITING_AFTER_MS) {
    return "expire";
  }

  return null;
}
