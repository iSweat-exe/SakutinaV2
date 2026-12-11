import { describe, expect, test } from "bun:test";

import { ShopError } from "@/domain/shop/shop-error.ts";
import { formatDuration, LIMITS, normalizeItem, parseDuration, validateEffect, type ItemDraft } from "@/domain/shop/shop-catalog.ts";
import { boostBonus, boostPercentOf, mergeEffects } from "@/domain/shop/shop-effects.ts";
import type { MemberEffect } from "@/domain/shop/shop-types.ts";

const NOW = new Date("2026-12-10T12:00:00Z");
const draft = (overrides: Partial<ItemDraft> = {}): ItemDraft => ({ name: "  Épée  ", kind: "object", price: 100, ...overrides });

function reason(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ShopError);
    expect((error as ShopError).code).toBe("invalid_item");

    return (error as ShopError).details.reason;
  }

  throw new Error("expected the item to be refused");
}

describe("catalogue : validation d'un article", () => {
  test("un brouillon valide est nettoyé et reçoit ses valeurs par défaut", () => {
    const item = normalizeItem("g", "i1", draft({ description: "  belle  ", icon: " ", imageUrl: null }), NOW);

    expect(item).toMatchObject({
      name: "Épée",
      description: "belle",
      icon: null,
      imageUrl: null,
      stock: null,
      active: true,
      effect: { type: "none" },
      archivedAt: null,
      createdAt: NOW,
    });
  });

  test.each([
    [{ name: "   " }, "name"],
    [{ name: "x".repeat(LIMITS.nameMax + 1) }, "name"],
    [{ description: "x".repeat(LIMITS.descriptionMax + 1) }, "description"],
    [{ icon: "x".repeat(LIMITS.iconMax + 1) }, "icon"],
    [{ imageUrl: "http://exemple.fr/a.png" }, "image"],
    [{ price: 0 }, "price"],
    [{ price: 1.5 }, "price"],
    [{ price: LIMITS.priceMax + 1 }, "price"],
    [{ stock: -1 }, "stock"],
    [{ maxPerMember: 0 }, "max_per_member"],
    [{ requiredDays: 0 }, "required_days"],
    [{ requiredRoleId: "abc" }, "required_role"],
    [{ availableFrom: new Date("2026-12-02"), availableUntil: new Date("2026-12-01") }, "window"],
    [{ availableFrom: new Date("2026-12-02"), availableUntil: new Date("2026-12-02") }, "window"],
    [{ kind: "nimporte" as never }, "kind"],
  ] as const)("refuse %o (%s)", (overrides, expected) => {
    expect(reason(() => normalizeItem("g", "i", draft(overrides as Partial<ItemDraft>), NOW))).toBe(expected);
  });

  test("le stock à zéro est permis (épuisé)", () => {
    expect(normalizeItem("g", "i", draft({ stock: 0 }), NOW).stock).toBe(0);
  });

  test("l'effet doit convenir au type : un rôle sans effet de rôle, un objet avec un effet, sont refusés", () => {
    expect(reason(() => normalizeItem("g", "i", draft({ kind: "role" }), NOW))).toBe("effect");
    expect(reason(() => normalizeItem("g", "i", draft({ kind: "object", effect: { type: "work_reset" } }), NOW))).toBe("effect");
    expect(reason(() => normalizeItem("g", "i", draft({ kind: "consumable" }), NOW))).toBe("effect");
    expect(
      reason(() => normalizeItem("g", "i", draft({ kind: "boost", effect: { type: "tax_shield", durationSeconds: 3600 } }), NOW)),
    ).toBe("effect");
  });

  test("seuls les objets et consommables sont revendables et transférables ; un rôle ou un boost jamais", () => {
    const object = normalizeItem("g", "i", draft({ transferable: true, sellable: true }), NOW);
    const role = normalizeItem(
      "g",
      "i",
      draft({ kind: "role", effect: { type: "role", roleId: "123456", durationSeconds: null }, transferable: true, sellable: true }),
      NOW,
    );

    expect(object).toMatchObject({ transferable: true, sellable: true });
    expect(role).toMatchObject({ transferable: false, sellable: false });
  });

  test("un article ne peut pas exiger lui-même, et une modification garde la date de création et la position", () => {
    const first = normalizeItem("g", "i", draft({ position: 4 }), NOW);
    const later = new Date("2026-12-11T00:00:00Z");
    const edited = normalizeItem("g", "i", draft({ requiredItemId: "i" }), later, first);

    expect(edited.requiredItemId).toBeNull();
    expect(edited.createdAt).toEqual(NOW);
    expect(edited.position).toBe(4);
    expect(normalizeItem("g", "i", draft({ requiredItemId: "autre" }), NOW).requiredItemId).toBe("autre");
  });
});

describe("catalogue : effets", () => {
  test("un rôle exige un identifiant Discord et une durée dans les bornes (ou permanent)", () => {
    expect(reason(() => validateEffect({ type: "role", roleId: "12", durationSeconds: null }))).toBe("role");
    expect(reason(() => validateEffect({ type: "role", roleId: "123456", durationSeconds: 59 }))).toBe("duration");
    expect(validateEffect({ type: "role", roleId: "123456", durationSeconds: null })).toEqual({
      type: "role",
      roleId: "123456",
      durationSeconds: null,
    });
  });

  test("un boost garde ses cibles connues, un pourcentage au-dessus de 100 et une durée bornée", () => {
    expect(reason(() => validateEffect({ type: "boost", targets: [], percent: 150, durationSeconds: 3600 }))).toBe("targets");
    expect(reason(() => validateEffect({ type: "boost", targets: ["work"], percent: 100, durationSeconds: 3600 }))).toBe("percent");
    expect(
      reason(() => validateEffect({ type: "boost", targets: ["work"], percent: LIMITS.boostPercentMax + 1, durationSeconds: 3600 })),
    ).toBe("percent");
    expect(reason(() => validateEffect({ type: "boost", targets: ["work"], percent: 150, durationSeconds: LIMITS.durationMax + 1 }))).toBe(
      "duration",
    );
    expect(validateEffect({ type: "boost", targets: ["work", "inconnu" as never], percent: 150, durationSeconds: 3600 })).toMatchObject({
      targets: ["work"],
    });
  });

  test("un coffre exige min ≤ max dans les bornes", () => {
    expect(reason(() => validateEffect({ type: "money", min: 0, max: 5 }))).toBe("money");
    expect(reason(() => validateEffect({ type: "money", min: 10, max: 5 }))).toBe("money");
    expect(validateEffect({ type: "money", min: 5, max: 5 })).toEqual({ type: "money", min: 5, max: 5 });
  });

  test("une protection d'impôt exige une durée dans les bornes", () => {
    expect(reason(() => validateEffect({ type: "tax_shield", durationSeconds: 1 }))).toBe("duration");
  });
});

describe("durées", () => {
  test("une durée saisie se lit en secondes, sinon null", () => {
    expect(parseDuration("7d")).toBe(604_800);
    expect(parseDuration("1d12h")).toBe(129_600);
    expect(parseDuration(" 30M ")).toBe(1_800);
    expect(parseDuration("")).toBeNull();
    expect(parseDuration("7")).toBeNull();
    expect(parseDuration("h2")).toBeNull();
    expect(parseDuration("2h1d")).toBeNull();
  });

  test("une durée s'affiche en français court", () => {
    expect(formatDuration(30)).toBe("1 min");
    expect(formatDuration(45 * 60)).toBe("45 min");
    expect(formatDuration(2 * 3_600)).toBe("2 h");
    expect(formatDuration(2 * 3_600 + 5 * 60)).toBe("2 h 05");
    expect(formatDuration(86_400)).toBe("1 j");
    expect(formatDuration(86_400 + 3 * 3_600)).toBe("1 j 3 h");
  });
});

describe("boosts actifs", () => {
  const effect = (overrides: Partial<MemberEffect>): MemberEffect => ({
    guildId: "g",
    memberId: "m",
    kind: "boost_work",
    percent: 150,
    expiresAt: new Date(NOW.getTime() + 3_600_000),
    ...overrides,
  });

  test("le plus fort des boosts non expirés s'applique, 100 sans boost", () => {
    const effects = [
      effect({ percent: 150 }),
      effect({ percent: 200 }),
      effect({ percent: 900, expiresAt: NOW }),
      effect({ kind: "boost_daily", percent: 300 }),
    ];

    expect(boostPercentOf(effects, "work", NOW)).toBe(200);
    expect(boostPercentOf(effects, "daily", NOW)).toBe(300);
    expect(boostPercentOf([], "work", NOW)).toBe(100);
  });

  test("le bonus est la part au-dessus de 100 %, arrondie à l'inférieur, jamais négative", () => {
    expect(boostBonus(100, 150)).toBe(50);
    expect(boostBonus(33, 150)).toBe(16);
    expect(boostBonus(100, 100)).toBe(0);
    expect(boostBonus(100, 50)).toBe(0);
  });

  test("prolonger un boost additionne la durée restante et garde le multiplicateur le plus fort, plafonné", () => {
    const current = effect({ percent: 200 });
    const [merged] = mergeEffects([current], "g", "m", ["boost_work"], 150, 3_600, 1000, NOW);

    expect(merged!.percent).toBe(200);
    expect(merged!.expiresAt.getTime()).toBe(current.expiresAt.getTime() + 3_600_000);

    const [capped] = mergeEffects([], "g", "m", ["boost_work"], 900, 3_600, 300, NOW);
    expect(capped!.percent).toBe(300);
    expect(capped!.expiresAt.getTime()).toBe(NOW.getTime() + 3_600_000);
  });

  test("un boost expiré ne se prolonge pas : il repart de maintenant", () => {
    const expired = effect({ expiresAt: new Date(NOW.getTime() - 1_000), percent: 500 });
    const [merged] = mergeEffects([expired], "g", "m", ["boost_work"], 150, 60, 1000, NOW);

    expect(merged).toMatchObject({ percent: 150 });
    expect(merged!.expiresAt.getTime()).toBe(NOW.getTime() + 60_000);
  });
});
