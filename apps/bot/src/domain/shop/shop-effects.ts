import type { BoostTarget, EffectKind, ItemEffect, MemberEffect, ShopState } from "@/domain/shop/shop-types.ts";

/** Les rôles Discord et les boosts concernés par un effet : ce qui doit exister pour qu'il s'applique. */
export function effectRole(effect: ItemEffect): string | null {
  return effect.type === "role" ? effect.roleId : null;
}

export const kindOfTarget = (target: BoostTarget): EffectKind => `boost_${target}`;

/**
 * Prolonge un boost ou une protection : la durée s'additionne à ce qui reste, le multiplicateur le plus fort des deux
 * s'applique, plafonné par le réglage du serveur. Renvoie les lignes à écrire.
 */
export function mergeEffects(
  existing: readonly MemberEffect[],
  guildId: string,
  memberId: string,
  kinds: readonly EffectKind[],
  percent: number,
  durationSeconds: number,
  maxPercent: number,
  now: Date,
): MemberEffect[] {
  return kinds.map((kind) => {
    const current = existing.find((effect) => effect.kind === kind && effect.expiresAt > now);
    const base = current ? current.expiresAt.getTime() : now.getTime();
    const wanted = Math.min(Math.max(percent, 100), maxPercent);

    return {
      guildId,
      memberId,
      kind,
      percent: current ? Math.max(current.percent, wanted) : wanted,
      expiresAt: new Date(base + durationSeconds * 1000),
    };
  });
}

/** Ce que produit l'application d'un effet : boosts écrits, rôle à donner côté Discord, argent versé. */
export type AppliedEffect = Readonly<{
  effects: readonly MemberEffect[];
  role: Readonly<{ roleId: string; durationSeconds: number | null }> | null;
  money: number;
}>;

export const NO_EFFECT: AppliedEffect = { effects: [], role: null, money: 0 };

export function boostEffect(
  effect: Extract<ItemEffect, { type: "boost" }>,
  state: ShopState,
  guildId: string,
  memberId: string,
  now: Date,
): MemberEffect[] {
  return mergeEffects(
    state.effects,
    guildId,
    memberId,
    effect.targets.map(kindOfTarget),
    effect.percent,
    effect.durationSeconds,
    state.settings.boostMaxPercent,
    now,
  );
}

export function shieldEffect(
  effect: Extract<ItemEffect, { type: "tax_shield" }>,
  state: ShopState,
  guildId: string,
  memberId: string,
  now: Date,
): MemberEffect[] {
  return mergeEffects(state.effects, guildId, memberId, ["tax_shield"], 100, effect.durationSeconds, 100, now);
}

/** Pourcentage de gain d'un boost actif (100 = aucun) : le plus fort des boosts non expirés pour cette cible. */
export function boostPercentOf(effects: readonly MemberEffect[], target: BoostTarget, now: Date): number {
  return effects
    .filter((effect) => effect.kind === kindOfTarget(target) && effect.expiresAt > now)
    .reduce((best, effect) => Math.max(best, effect.percent), 100);
}

/** Le bonus d'un gain de `base` pièces avec un boost de `percent` % (150 → la moitié de `base`, arrondie à l'inférieur). */
export const boostBonus = (base: number, percent: number): number => Math.floor((base * Math.max(percent - 100, 0)) / 100);
