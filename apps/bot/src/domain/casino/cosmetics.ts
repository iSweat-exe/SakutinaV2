export type CosmeticSlot = "backs" | "chips" | "felt" | "frames";

export type CosmeticRule = Readonly<{
  slot: CosmeticSlot;
  id: string;
  /** Sold for coins. */
  price?: number;
  /** Unlocks by itself at this level. */
  level?: number;
  /** Reserved to the people who develop the bot: never sold, granted to them. */
  developer?: true;
}>;

/**
 * What the shop of the Activity sells. The interface owns how each item looks; the server owns what it costs and who
 * may have it, so a client can never wear or buy something it should not.
 */
export const COSMETIC_RULES: readonly CosmeticRule[] = [
  { slot: "backs", id: "bonbon" },
  { slot: "backs", id: "neon" },
  { slot: "backs", id: "galaxie" },
  { slot: "backs", id: "damier", price: 800 },
  { slot: "backs", id: "lave", level: 15 },
  { slot: "backs", id: "dore", price: 5_000 },
  { slot: "backs", id: "dev-prisme", developer: true },
  { slot: "chips", id: "rose" },
  { slot: "chips", id: "menthe" },
  { slot: "chips", id: "glace" },
  { slot: "chips", id: "raisin", price: 600 },
  { slot: "chips", id: "citron", level: 14 },
  { slot: "chips", id: "onyx", price: 3_000 },
  { slot: "chips", id: "dev-violet", developer: true },
  { slot: "felt", id: "emeraude" },
  { slot: "felt", id: "nuit" },
  { slot: "felt", id: "cerise" },
  { slot: "felt", id: "ocean", price: 900 },
  { slot: "felt", id: "sunset", level: 13 },
  { slot: "felt", id: "pistache", price: 1_500 },
  { slot: "felt", id: "dev-aurore", developer: true },
  { slot: "frames", id: "none" },
  { slot: "frames", id: "or" },
  { slot: "frames", id: "neonf", price: 700 },
  { slot: "frames", id: "flammes", level: 10 },
  { slot: "frames", id: "arcen", price: 2_500 },
  { slot: "frames", id: "couronne", price: 6_000 },
  { slot: "frames", id: "dev-code", developer: true },
];

export const cosmeticKey = (slot: CosmeticSlot, id: string): string => `${slot}:${id}`;

export function cosmeticRule(slot: string, id: string): CosmeticRule | undefined {
  return COSMETIC_RULES.find((rule) => rule.slot === slot && rule.id === id);
}

/** Keys of the items a developer owns without buying them. */
export const DEVELOPER_COSMETICS: readonly string[] = COSMETIC_RULES.filter((rule) => rule.developer).map((rule) =>
  cosmeticKey(rule.slot, rule.id),
);

/** Whether a member may wear an item: free, unlocked by level, or listed in what they own (bought or developer). */
export function canWear(rule: CosmeticRule, owned: readonly string[], level: number): boolean {
  if (rule.price !== undefined || rule.developer) return owned.includes(cosmeticKey(rule.slot, rule.id));

  return rule.level === undefined || level >= rule.level;
}
