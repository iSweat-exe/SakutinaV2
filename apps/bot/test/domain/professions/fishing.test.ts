import { expect, test } from "bun:test";

import {
  BAIT_ID,
  BITE_MAX_MS,
  BITE_MIN_MS,
  BITE_WINDOW_MS,
  CAST_COOLDOWN_MS,
  FISH,
  FISHING_ID,
  MIN_REACTION_MS,
  REEL_GRACE_MS,
  STALE_BITING_AFTER_MS,
  STALE_WAITING_AFTER_MS,
  biteDelay,
  planAbandon,
  planAttach,
  planBite,
  planCast,
  planExpire,
  planReel,
  rollFish,
  staleKind,
} from "@/domain/professions/fishing.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import { emptyState, type CastRow, type ProfessionState } from "@/domain/professions/profession-types.ts";

const T0 = new Date("2026-06-01T12:00:00Z");
const after = (ms: number) => new Date(T0.getTime() + ms);

const angler = (patch: Partial<ProfessionState> = {}): ProfessionState => ({
  ...emptyState(),
  memberships: new Map([[FISHING_ID, 0]]),
  inventory: new Map([[BAIT_ID, 3]]),
  ...patch,
});

const refused = (run: () => unknown): string | null => {
  try {
    run();
  } catch (error) {
    return error instanceof ProfessionError ? error.code : "other";
  }

  return null;
};

const biting = (patch: Partial<CastRow> = {}): CastRow => ({
  state: "biting",
  channelId: "c",
  messageId: "m",
  startedAt: T0,
  biteAt: after(5_000),
  expiresAt: after(5_000 + BITE_WINDOW_MS),
  finishedAt: null,
  ...patch,
});

test("le délai avant la touche reste dans sa fourchette", () => {
  expect(biteDelay(() => 0)).toBe(BITE_MIN_MS);
  expect(biteDelay(() => 0.999999)).toBe(BITE_MAX_MS);
});

test("lancer exige l'accès et un appât, en consomme un et programme la touche", () => {
  expect(refused(() => planCast(T0, () => 0)(emptyState()))).toBe("not_unlocked");
  expect(refused(() => planCast(T0, () => 0)(angler({ inventory: new Map() })))).toBe("no_bait");

  const plan = planCast(T0, () => 0)(angler());

  expect(plan.writes.inventory).toEqual([{ itemId: BAIT_ID, delta: -1 }]);
  expect(plan.result.biteAt.getTime()).toBe(T0.getTime() + BITE_MIN_MS);
  expect(plan.result.baitLeft).toBe(2);
  expect(plan.writes.cast?.state).toBe("waiting");
});

test("une seule ligne à l'eau par joueur, puis un délai entre deux lancers", () => {
  const waiting = planCast(T0, () => 0)(angler()).writes.cast!;

  expect(refused(() => planCast(after(1_000), () => 0)(angler({ cast: waiting })))).toBe("cast_active");

  const done: CastRow = { ...waiting, state: "caught", finishedAt: T0 };

  expect(refused(() => planCast(after(CAST_COOLDOWN_MS - 1), () => 0)(angler({ cast: done })))).toBe("cooldown");
  expect(refused(() => planCast(after(CAST_COOLDOWN_MS), () => 0)(angler({ cast: done })))).toBeNull();
});

test("la touche n'arrive qu'une fois et ouvre la fenêtre", () => {
  const waiting = planCast(T0, () => 0)(angler()).writes.cast!;
  const plan = planBite(after(BITE_MIN_MS))(angler({ cast: waiting }));

  expect(plan.result?.getTime()).toBe(after(BITE_MIN_MS + BITE_WINDOW_MS).getTime());
  expect(plan.writes.cast?.state).toBe("biting");
  expect(planBite(after(BITE_MIN_MS + 1))(angler({ cast: plan.writes.cast! })).result).toBeNull();
  expect(planBite(T0)(angler()).result).toBeNull();
});

test("remonter avant la touche fait fuir le poisson et l'appât est perdu", () => {
  const waiting = planCast(T0, () => 0)(angler()).writes.cast!;
  const plan = planReel(after(1_000), () => 0)(angler({ cast: waiting }));

  expect(plan.result.kind).toBe("early");
  expect(plan.writes.cast?.state).toBe("escaped");
  expect(plan.writes.inventory).toBeUndefined();
});

test("remonter dans la fenêtre attrape un poisson, avec de l'expérience", () => {
  const plan = planReel(after(5_000 + 1_000), () => 0)(angler({ cast: biting() }));

  expect(plan.result.kind).toBe("caught");
  expect(plan.writes.cast?.state).toBe("caught");
  expect(plan.writes.inventory).toHaveLength(1);
  expect(plan.writes.xp?.[0]?.delta).toBeGreaterThan(0);
});

test("une réaction inhumainement rapide est refusée sans punition au-delà de la prise", () => {
  const plan = planReel(after(5_000 + MIN_REACTION_MS - 1), () => 0)(angler({ cast: biting() }));

  expect(plan.result.kind).toBe("too_fast");
  expect(plan.writes.inventory).toBeUndefined();
});

test("la grâce couvre la latence ; au-delà le poisson s'est échappé", () => {
  const expires = 5_000 + BITE_WINDOW_MS;

  expect(planReel(after(expires + REEL_GRACE_MS), () => 0)(angler({ cast: biting() })).result.kind).toBe("caught");
  expect(planReel(after(expires + REEL_GRACE_MS + 1), () => 0)(angler({ cast: biting() })).result.kind).toBe("late");
});

test("une ligne déjà terminée ne se remonte pas une seconde fois (double clic)", () => {
  const first = planReel(after(6_000), () => 0)(angler({ cast: biting() }));
  const second = planReel(after(6_001), () => 0)(angler({ cast: first.writes.cast! }));

  expect(second.result.kind).toBe("none");
  expect(second.writes).toEqual({});
});

test("l'expiration ne touche qu'une ligne qui mord encore, une fois la grâce passée", () => {
  const expires = 5_000 + BITE_WINDOW_MS;

  expect(planExpire(after(expires))(angler({ cast: biting() })).result).toBe(false);
  expect(planExpire(after(expires + REEL_GRACE_MS))(angler({ cast: biting() })).result).toBe(true);
  expect(planExpire(after(expires + REEL_GRACE_MS))(angler({ cast: biting({ state: "caught", finishedAt: T0 }) })).result).toBe(false);
});

test("abandonner rend l'appât et ne s'applique qu'à une ligne à l'eau", () => {
  const plan = planAbandon(after(100))(angler({ cast: biting() }));

  expect(plan.result).toBe(true);
  expect(plan.writes.inventory).toEqual([{ itemId: BAIT_ID, delta: 1 }]);
  expect(plan.writes.cast?.state).toBe("abandoned");
  expect(planAbandon(after(100))(angler({ cast: biting({ state: "escaped", finishedAt: T0 }) })).result).toBe(false);
});

test("le message est rattaché à la ligne tant qu'elle est à l'eau", () => {
  const waiting = planCast(T0, () => 0)(angler()).writes.cast!;

  expect(planAttach("c9", "m9")(angler({ cast: waiting })).writes.cast).toMatchObject({ channelId: "c9", messageId: "m9" });
  expect(planAttach("c9", "m9")(angler()).result).toBe(false);
});

test("le balayage reprend les lignes dont le minuteur a disparu, et seulement elles", () => {
  const waiting: CastRow = { ...biting({ state: "waiting", expiresAt: null }), biteAt: T0 };

  expect(staleKind(waiting, after(STALE_WAITING_AFTER_MS))).toBeNull();
  expect(staleKind(waiting, after(STALE_WAITING_AFTER_MS + 1))).toBe("abandon");

  const open = biting({ expiresAt: T0 });

  expect(staleKind(open, after(STALE_BITING_AFTER_MS))).toBeNull();
  expect(staleKind(open, after(STALE_BITING_AFTER_MS + 1))).toBe("expire");
  expect(staleKind(biting({ state: "caught", finishedAt: T0 }), after(1e9))).toBeNull();
});

test("les poissons rares ne sortent pas avant leur niveau et les poids sont cohérents", () => {
  const seen = new Set<string>();

  for (let step = 0; step < 1_000; step += 1) {
    seen.add(rollFish(1, () => step / 1_000).id);
  }

  expect([...seen].every((id) => FISH.find((fish) => fish.id === id)!.minLevel <= 1)).toBe(true);
  expect(rollFish(20, () => 0.99999).id).toBe("koi");
  expect(rollFish(1, () => 0).id).toBe("carp");
});

test("à l'appât près, le poisson moyen d'un niveau 1 rapporte un peu plus que son coût, jamais beaucoup plus", () => {
  const pool = FISH.filter((fish) => fish.minLevel <= 1);
  const total = pool.reduce((sum, fish) => sum + fish.weight, 0);
  const expected = pool.reduce((sum, fish) => sum + (fish.price * fish.weight) / total, 0);

  expect(expected).toBeGreaterThan(9);
  expect(expected).toBeLessThan(9 * 1.5);
});
