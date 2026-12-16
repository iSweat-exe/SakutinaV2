import { expect, test } from "bun:test";

import { messages } from "@/discord/messages.ts";
import { professionHandlers } from "@/discord/professions/handlers.ts";
import { PROFESSIONS } from "@/domain/professions/catalog.ts";

test("chaque métier du catalogue a un gestionnaire de jeu, et inversement", () => {
  expect(professionHandlers.map((handler) => handler.professionId).sort()).toEqual(PROFESSIONS.map((profession) => profession.id).sort());
});

test("chaque métier et chaque ressource a son texte français", () => {
  for (const profession of PROFESSIONS) {
    expect(messages.job.professions[profession.id], `nom du métier ${profession.id}`).toBeDefined();

    for (const item of profession.items) {
      expect(messages.job.items[item.id], `nom de la ressource ${item.id}`).toBeDefined();
      expect(messages.job.rarities[item.rarity]).toBeDefined();
    }
  }
});

test("les prix de base sont des entiers positifs et les produits sont vendables", () => {
  for (const profession of PROFESSIONS) {
    expect(profession.unlockPrice).toBeGreaterThan(0);

    for (const item of profession.items) {
      expect(Number.isInteger(item.basePrice) && item.basePrice > 0).toBe(true);
      expect(item.professionId).toBe(profession.id);
    }

    expect(profession.items.some((item) => item.kind === "product")).toBe(true);
  }
});
