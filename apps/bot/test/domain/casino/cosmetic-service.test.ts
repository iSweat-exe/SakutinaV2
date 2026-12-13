import { describe, expect, test } from "bun:test";

import { MemoryCosmeticStore } from "@/database/in-memory/memory-cosmetic-store.ts";
import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { CosmeticError, CosmeticService } from "@/domain/casino/cosmetic-service.ts";
import { COSMETIC_RULES, DEVELOPER_COSMETICS } from "@/domain/casino/cosmetics.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";

const GUILD = "g";

async function scene(funds: number) {
  const economy = new EconomyService(new MemoryEconomyStore());

  await economy.grantStartingBalance(GUILD, "a", funds);

  return { economy, shop: new CosmeticService(new MemoryCosmeticStore(), economy) };
}

describe("boutique de l'Activity", () => {
  test("acheter débite le prix et garde l'article", async () => {
    const { economy, shop } = await scene(1_000);

    expect(await shop.buy(GUILD, "a", "backs", "damier", false)).toContain("backs:damier");
    expect((await economy.getAccount(GUILD, "a")).wallet).toBe(200);
    expect(await shop.owned(GUILD, "a", false)).toEqual(["backs:damier"]);
  });

  test("pas assez de pièces : rien n'est acheté", async () => {
    const { shop } = await scene(100);

    await expect(shop.buy(GUILD, "a", "backs", "dore", false)).rejects.toMatchObject({ code: "insufficient_funds" });
    expect(await shop.owned(GUILD, "a", false)).toEqual([]);
  });

  test("un article déjà possédé ne se paie pas deux fois", async () => {
    const { economy, shop } = await scene(2_000);

    await shop.buy(GUILD, "a", "chips", "raisin", false);
    await expect(shop.buy(GUILD, "a", "chips", "raisin", false)).rejects.toBeInstanceOf(CosmeticError);
    expect((await economy.getAccount(GUILD, "a")).wallet).toBe(1_400);
  });

  test("seuls les articles à prix s'achètent : niveau, gratuit, développeur et inconnu sont refusés", async () => {
    const { shop } = await scene(10_000);

    await expect(shop.buy(GUILD, "a", "backs", "lave", false)).rejects.toMatchObject({ code: "not_for_sale" });
    await expect(shop.buy(GUILD, "a", "backs", "bonbon", false)).rejects.toMatchObject({ code: "not_for_sale" });
    await expect(shop.buy(GUILD, "a", "backs", "dev-prisme", false)).rejects.toMatchObject({ code: "not_for_sale" });
    await expect(shop.buy(GUILD, "a", "backs", "nope", false)).rejects.toMatchObject({ code: "unknown_item" });
  });

  test("les développeurs possèdent leurs articles uniques, les autres non", async () => {
    const { shop } = await scene(0);

    expect(DEVELOPER_COSMETICS.length).toBeGreaterThanOrEqual(4);
    expect(await shop.owned(GUILD, "a", true)).toEqual(expect.arrayContaining([...DEVELOPER_COSMETICS]));
    expect(await shop.owned(GUILD, "a", false)).toEqual([]);
  });

  test("/me forget efface les achats", async () => {
    const { shop } = await scene(1_000);

    await shop.buy(GUILD, "a", "backs", "damier", false);
    await shop.forget(GUILD, "a");
    expect(await shop.owned(GUILD, "a", false)).toEqual([]);
  });

  test("le catalogue n'a ni doublon ni article à la fois à prix et à niveau", () => {
    const keys = COSMETIC_RULES.map((rule) => `${rule.slot}:${rule.id}`);

    expect(new Set(keys).size).toBe(keys.length);
    expect(COSMETIC_RULES.filter((rule) => rule.price !== undefined && rule.level !== undefined)).toEqual([]);
  });
});
