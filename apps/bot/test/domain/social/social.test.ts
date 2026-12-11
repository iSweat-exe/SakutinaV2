import { expect, test } from "bun:test";

import { MemorySocialStore } from "@/database/in-memory/memory-social-store.ts";
import { combineEffects, noEffects, type EconomyEffects } from "@/domain/economy/economy-effects.ts";
import { MarriageEffects } from "@/domain/social/marriage-effects.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { SocialService } from "@/domain/social/social-service.ts";
import {
  FALLBACK_GIFS,
  MARRIAGE_DAILY_BOOST_PERCENT,
  SOCIAL_ACTIONS,
  isSocialAction,
  partnerOf,
  type Gif,
} from "@/domain/social/social-types.ts";
import { GUILD, ME, OTHER, createContext } from "../../support/fakes.ts";

const GUILD_B = "guild-b";

function setup(random = 0) {
  const store = new MemorySocialStore();
  const provider = { next: { url: "https://nekos.example/a.gif", animeName: "Anime" } as Gif | null, asked: [] as string[] };
  const service = new SocialService(
    store,
    {
      random: async (action) => {
        provider.asked.push(action);

        return provider.next;
      },
    },
    () => random,
  );

  return { store, service, provider };
}

const refusal = async (work: Promise<unknown>): Promise<string> => {
  try {
    await work;
  } catch (error) {
    return error instanceof SocialError ? error.code : "other";
  }

  return "none";
};

test("la liste des actions : 24, sans doublon, reconnaissable", () => {
  expect(SOCIAL_ACTIONS).toHaveLength(24);
  expect(new Set(SOCIAL_ACTIONS).size).toBe(24);
  expect(isSocialAction("hug")).toBe(true);
  expect(isSocialAction("slap")).toBe(false);
});

test("une interaction avec cible compte pour la cible, sur ce serveur seulement ; sans cible, rien n'est compté", async () => {
  const { service } = setup();

  expect((await service.interact(GUILD, ME, OTHER, "hug")).count).toBe(1);
  expect((await service.interact(GUILD, ME, OTHER, "hug")).count).toBe(2);
  expect((await service.interact(GUILD, ME, OTHER, "pat")).count).toBe(1);
  expect((await service.interact(GUILD_B, ME, OTHER, "hug")).count).toBe(1);
  // Le compteur est celui de celui qui reçoit.
  expect((await service.interact(GUILD, OTHER, ME, "hug")).count).toBe(1);
  expect((await service.interact(GUILD, ME, null, "hug")).count).toBeNull();
  expect((await service.interact(GUILD, ME, OTHER, "hug")).count).toBe(3);
});

test("on ne s'inflige pas une interaction ; module et actions fermés sont refusés, sans rien compter", async () => {
  const { store, service } = setup();

  expect(await refusal(service.interact(GUILD, ME, ME, "hug"))).toBe("self");

  store.setActionEnabled(GUILD, "bite", false);
  expect(await refusal(service.interact(GUILD, ME, OTHER, "bite"))).toBe("action_disabled");
  expect((await service.interact(GUILD, ME, OTHER, "hug")).count).toBe(1);
  // Fermée sur un serveur, ouverte sur l'autre.
  expect((await service.interact(GUILD_B, ME, OTHER, "bite")).count).toBe(1);

  store.setActionEnabled(GUILD, "bite", true);
  expect((await service.interact(GUILD, ME, OTHER, "bite")).count).toBe(1);

  store.setSettings(GUILD, { enabled: false });
  expect(await refusal(service.interact(GUILD, ME, OTHER, "hug"))).toBe("module_disabled");
  expect((await service.interact(GUILD_B, ME, OTHER, "hug")).count).toBe(1);
});

test("GIF : nekos.best par défaut, ceux du serveur selon le réglage, un GIF de secours en dernier recours", async () => {
  const { store, service, provider } = setup(0);

  // Sans GIF du serveur : celui de nekos.best, avec le nom de l'anime.
  expect((await service.interact(GUILD, ME, null, "hug")).gif).toEqual({ url: "https://nekos.example/a.gif", animeName: "Anime" });
  expect(provider.asked).toEqual(["hug"]);

  // Avec des GIF du serveur et un tirage bas : ceux du serveur ; un tirage haut : nekos.best.
  store.addGif(GUILD, "hug", "https://srv.example/1.gif");
  store.addGif(GUILD, "hug", "https://srv.example/2.gif");
  expect((await service.interact(GUILD, ME, null, "hug")).gif).toEqual({ url: "https://srv.example/1.gif" });

  const high = setup(0.99);
  high.store.addGif(GUILD, "hug", "https://srv.example/1.gif");
  expect((await high.service.interact(GUILD, ME, null, "hug")).gif.url).toBe("https://nekos.example/a.gif");

  // « Seulement les GIF du serveur » : jamais nekos.best, même au tirage haut ; mais seulement pour les actions qui en ont.
  high.store.setSettings(GUILD, { customGifsOnly: true });
  high.provider.asked.length = 0;
  expect((await high.service.interact(GUILD, ME, null, "hug")).gif.url).toBe("https://srv.example/1.gif");
  expect((await high.service.interact(GUILD, ME, null, "pat")).gif.url).toBe("https://nekos.example/a.gif");
  expect(high.provider.asked).toEqual(["pat"]);

  // nekos.best injoignable : les GIF du serveur s'il y en a, sinon un des deux GIF de secours.
  const down = setup(0.99);
  down.provider.next = null;
  down.store.addGif(GUILD, "hug", "https://srv.example/1.gif");
  expect((await down.service.interact(GUILD, ME, null, "hug")).gif.url).toBe("https://srv.example/1.gif");
  expect(FALLBACK_GIFS).toContain((await down.service.interact(GUILD, ME, null, "pat")).gif.url);
});

test("mariage : un seul partenaire, global, avec des refus précis", async () => {
  const { store, service } = setup();

  await service.checkProposal(GUILD, ME, OTHER);
  expect(await refusal(service.checkProposal(GUILD, ME, ME))).toBe("self");

  const marriage = await service.marry(GUILD, ME, OTHER);
  expect(partnerOf(marriage, ME)).toBe(OTHER);
  expect(partnerOf(marriage, OTHER)).toBe(ME);
  // Global : visible depuis n'importe quel serveur.
  expect(await service.marriageOf(OTHER)).toMatchObject({ id: marriage.id });
  expect(await refusal(service.checkProposal(GUILD_B, ME, "333"))).toBe("already_married");
  expect(await refusal(service.checkProposal(GUILD_B, "333", ME))).toBe("target_married");
  expect(await refusal(service.marry(GUILD, "333", OTHER))).toBe("target_married");
  expect(await refusal(service.marry(GUILD, ME, "333"))).toBe("already_married");

  // Un serveur peut fermer le mariage : plus de demande ni d'acceptation chez lui, mais on peut toujours divorcer.
  store.setSettings(GUILD_B, { marriageEnabled: false });
  expect(await refusal(service.checkProposal(GUILD_B, "333", "444"))).toBe("marriage_disabled");
  expect(await refusal(service.marry(GUILD_B, "333", "444"))).toBe("marriage_disabled");
  store.setSettings(GUILD_B, { enabled: false });
  expect(await refusal(service.checkProposal(GUILD_B, "333", "444"))).toBe("module_disabled");
  expect(await service.marriageOpen(GUILD_B)).toBe(false);
  expect(await service.marriageOpen(GUILD)).toBe(true);

  expect(await service.divorce(ME)).toMatchObject({ id: marriage.id });
  expect(await service.marriageOf(OTHER)).toBeNull();
  expect(await refusal(service.divorce(ME))).toBe("not_married");

  // Divorcé, on peut se remarier ailleurs.
  await service.marry(GUILD, ME, "333");
  await service.forget(GUILD, ME);
  expect(await service.marriageOf("333")).toBeNull();
});

test("le mariage ajoute 10 % à la récompense quotidienne, seulement là où il est ouvert et seulement pour le daily", async () => {
  const store = new MemorySocialStore();
  const effects = new MarriageEffects(store);

  expect(await effects.boostPercent(GUILD, ME, "daily")).toBe(100);

  await store.marry(ME, OTHER, new Date());
  expect(await effects.boostPercent(GUILD, ME, "daily")).toBe(MARRIAGE_DAILY_BOOST_PERCENT);
  expect(await effects.boostPercent(GUILD, OTHER, "daily")).toBe(110);
  expect(await effects.boostPercent(GUILD, ME, "work")).toBe(100);
  expect(await effects.boostPercent(GUILD, ME, "interest")).toBe(100);
  expect(await effects.boostPercent(GUILD, "333", "daily")).toBe(100);

  store.setSettings(GUILD, { marriageEnabled: false });
  expect(await effects.boostPercent(GUILD, ME, "daily")).toBe(100);
  expect(await effects.boostPercent(GUILD_B, ME, "daily")).toBe(110);
  expect(await effects.boostsOf()).toEqual(new Map());
  expect(await effects.shielded()).toEqual(new Set());
});

test("plusieurs sources d'effets : les boosts s'additionnent, les protections se réunissent", async () => {
  const shop: EconomyEffects = {
    boostPercent: async (_g, _m, target) => (target === "daily" ? 150 : 100),
    boostsOf: async () => new Map([["a", 200]]),
    shielded: async () => new Set(["a"]),
  };
  const marriage: EconomyEffects = {
    boostPercent: async () => 110,
    boostsOf: async () =>
      new Map([
        ["a", 110],
        ["b", 110],
      ]),
    shielded: async () => new Set(["b"]),
  };
  const both = combineEffects(shop, marriage);
  const now = new Date();

  expect(await both.boostPercent(GUILD, ME, "daily", now)).toBe(160);
  expect(await both.boostPercent(GUILD, ME, "work", now)).toBe(110);
  expect(await combineEffects(noEffects, noEffects).boostPercent(GUILD, ME, "daily", now)).toBe(100);
  expect(await both.boostsOf(GUILD, "interest", now)).toEqual(
    new Map([
      ["a", 210],
      ["b", 110],
    ]),
  );
  expect(await both.shielded(GUILD, now)).toEqual(new Set(["a", "b"]));
});

test("un membre marié touche plus à /economy daily, payé par la réserve, et pas sur un serveur où le mariage est fermé", async () => {
  const single = createContext();
  const married = createContext();

  await married.socialStore.marry(ME, OTHER, new Date());

  const base = await single.economyService.daily(GUILD, ME, "d1", 10);
  const bonus = await married.economyService.daily(GUILD, ME, "d1", 10);

  expect(bonus.entry.amount).toBeGreaterThan(base.entry.amount);
  expect(bonus.entry.amount).toBeLessThanOrEqual(Math.ceil(base.entry.amount * 1.1) + 1);

  const closed = createContext();
  await closed.socialStore.marry(ME, OTHER, new Date());
  closed.socialStore.setSettings(GUILD, { marriageEnabled: false });
  expect((await closed.economyService.daily(GUILD, ME, "d1", 10)).entry.amount).toBe(base.entry.amount);
});
