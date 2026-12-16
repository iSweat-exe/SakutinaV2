import { afterEach, describe, expect, test } from "bun:test";

import type { AdventureAction, AdventureReply } from "@sakutina/activity-protocol";
import { AdventureApi } from "@/adventure/adventure-api.ts";
import { adventureTexts } from "@/app/composition/adventure.ts";
import { CASINO_SHARES } from "@/domain/economy/economy-rules.ts";
import { FarmingService } from "@/domain/professions/farming-service.ts";
import { seedIdOf } from "@/domain/professions/farming.ts";
import { FishingService } from "@/domain/professions/fishing-service.ts";
import { BAIT_ID, BITE_WINDOW_MS, MIN_REACTION_MS } from "@/domain/professions/fishing.ts";
import { ProfessionService } from "@/domain/professions/profession-service.ts";
import { createContext } from "../support/fakes.ts";

const GUILD = "guild";
const ME = "111";
const OTHER = "222";

let now = new Date();
const advance = (ms: number) => {
  now = new Date(now.getTime() + ms);
};
let counter = 0;
const id = (): string => `req-${(counter += 1).toString().padStart(8, "0")}`;

const apis: AdventureApi[] = [];

/** The limiter reads its own clock: by default it runs fast enough for no test to hit it; the limiting tests use the real one. */
function setup(options: { realLimits?: boolean } = {}) {
  let limiterClock = 0;

  const fixture = createContext();
  const { context, professionStore } = fixture;
  const fishing = new FishingService(
    professionStore,
    () => now,
    () => 0,
  );
  const professions = new ProfessionService(professionStore, () => now);
  const farming = new FarmingService(
    professionStore,
    () => now,
    () => 0.5,
  );
  const api = new AdventureApi(
    {
      economy: context.economyService,
      shop: context.shopService,
      progress: context.progressService,
      professions,
      farming,
      fishing,
      guilds: context.guildService,
      quotes: context.quoteService,
      texts: adventureTexts,
      memberContext: async () => ({ roleIds: [], joinedAt: null }),
      level: async () => ({ level: 3, into: 10, needed: 100 }),
      now: () => now,
    },
    options.realLimits ? {} : { now: () => (limiterClock += 700) },
  );

  apis.push(api);

  const call = <T extends AdventureAction["type"]>(
    action: Extract<AdventureAction, { type: T }>,
    member = ME,
  ): Promise<AdventureReply<T>> => api.handle({ guildId: GUILD, memberId: member }, action);
  /** A successful reply's data; fails the test otherwise. */
  const data = async <T extends AdventureAction["type"]>(action: Extract<AdventureAction, { type: T }>, member = ME) => {
    const reply = await call(action, member);

    if (!reply.ok) throw new Error(`refused: ${reply.error}`);

    return reply.data;
  };

  return { ...fixture, api, call, data, professions, fishing };
}

afterEach(() => {
  for (const api of apis.splice(0)) api.dispose();
});

describe("compte", () => {
  test("le résumé donne le niveau, les délais et les métiers", async () => {
    const { data, call } = setup();
    const overview = await data({ type: "overview" });

    expect(overview.level).toEqual({ level: 3, into: 10, needed: 100 });
    expect(overview.daily.readyAt).toBe(0);
    expect(overview.professions.map((entry) => entry.id)).toEqual(["farming", "fishing"]);
    expect(overview.professions[0]?.name).toBe("Ferme");

    const reply = await call({ type: "overview" });

    expect(reply.ok && reply.balance.currency).toBeTruthy();
  });

  test("le daily paie via le grand livre, se rejoue sans repayer et respecte le délai", async () => {
    const { data, call, economyService } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 100);
    const requestId = id();
    const first = await data({ type: "daily", requestId });

    expect(first.amount).toBeGreaterThan(0);
    expect(first.replayed).toBe(false);

    const wallet = (await economyService.getAccount(GUILD, ME)).wallet;
    const again = await data({ type: "daily", requestId });

    expect(again.replayed).toBe(true);
    expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(wallet);

    const second = await call({ type: "daily", requestId: id() });

    expect(second).toMatchObject({ ok: false, error: "cooldown" });
    expect(second.ok === false && (second.details?.remainingMs ?? 0)).toBeGreaterThan(0);
  });

  test("le travail passe par les mêmes règles que /economy work", async () => {
    const { data, call } = setup();
    const first = await data({ type: "work", requestId: id() });

    expect(first.amount).toBeGreaterThan(0);
    expect(await call({ type: "work", requestId: id() })).toMatchObject({ ok: false, error: "cooldown" });
  });

  test("deux joueurs ne partagent ni les délais ni les clés", async () => {
    const { data } = setup();
    const requestId = id();

    expect((await data({ type: "work", requestId }, ME)).replayed).toBe(false);
    expect((await data({ type: "work", requestId }, OTHER)).replayed).toBe(false);
  });
});

describe("limitation de débit", () => {
  test("une rafale de requêtes est refusée avec le délai d'attente", async () => {
    const { call } = setup({ realLimits: true });
    const replies = [];

    for (let index = 0; index < 40; index += 1) replies.push(await call({ type: "overview" }));

    const refused = replies.find((reply) => !reply.ok);

    expect(refused).toMatchObject({ ok: false, error: "rate_limited" });
    expect(refused && !refused.ok && refused.details?.remainingMs).toBeGreaterThan(0);
  });

  test("les actions qui changent quelque chose ont leur propre plafond, plus strict", async () => {
    const { call } = setup({ realLimits: true });
    const replies = [];

    for (let index = 0; index < 12; index += 1) replies.push(await call({ type: "daily", requestId: id() }));

    expect(replies.some((reply) => !reply.ok && reply.error === "rate_limited")).toBe(true);
  });

  test("la limite est par joueur", async () => {
    const { call } = setup({ realLimits: true });

    for (let index = 0; index < 40; index += 1) await call({ type: "overview" }, ME);

    expect((await call({ type: "overview" }, OTHER)).ok).toBe(true);
  });
});

describe("métiers", () => {
  test("choisir, acheter des graines, planter, récolter et vendre rapporte via le marché", async () => {
    const { data, call, economyService } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 5_000);

    expect(await call({ type: "job_view", professionId: "farming" })).toMatchObject({ ok: false, error: "not_unlocked" });

    await data({ type: "job_unlock", requestId: id(), professionId: "farming" });
    await data({ type: "job_buy", requestId: id(), itemId: seedIdOf("wheat"), quantity: 3 });

    const planted = await data({ type: "job_move", action: { professionId: "farming", move: "plant", cropId: "wheat" } });

    expect(planted.result).toMatchObject({ move: "plant", planted: 3 });
    expect(planted.view.professionId === "farming" && planted.view.plots.filter((plot) => plot.state === "growing")).toHaveLength(3);
    expect(await call({ type: "job_move", action: { professionId: "farming", move: "harvest" } })).toMatchObject({
      ok: false,
      error: "nothing_ready",
    });

    advance(16 * 60_000);

    const harvested = await data({ type: "job_move", action: { professionId: "farming", move: "harvest" } });

    expect(harvested.result.move === "harvest" && harvested.result.gathered[0]).toMatchObject({ itemId: "wheat", name: "Blé" });

    const before = (await economyService.getAccount(GUILD, ME)).wallet;
    const sale = await data({ type: "job_sell", requestId: id(), itemId: "wheat", quantity: "all" });

    expect(sale.total).toBeGreaterThan(0);
    expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(before + sale.total);

    const jobs = await data({ type: "jobs" });

    expect(jobs.prices.find((price) => price.itemId === "wheat")?.price).toBeGreaterThan(0);
    expect(jobs.stock.find((stack) => stack.id === "wheat")).toBeUndefined();
  });

  test("une vente rejouée avec la même clé ne repaie pas", async () => {
    const { data, economyService } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 5_000);
    await data({ type: "job_unlock", requestId: id(), professionId: "farming" });
    await data({ type: "job_buy", requestId: id(), itemId: seedIdOf("wheat"), quantity: 1 });
    await data({ type: "job_move", action: { professionId: "farming", move: "plant", cropId: "wheat" } });
    advance(16 * 60_000);
    await data({ type: "job_move", action: { professionId: "farming", move: "harvest" } });

    const requestId = id();
    const first = await data({ type: "job_sell", requestId, itemId: "wheat", quantity: 1 });
    const wallet = (await economyService.getAccount(GUILD, ME)).wallet;
    const replay = await data({ type: "job_sell", requestId, itemId: "wheat", quantity: 1 });

    expect(first.replayed).toBe(false);
    expect(replay.replayed).toBe(true);
    expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(wallet);
  });

  test("un solde insuffisant et un métier inconnu sont des refus clairs", async () => {
    const { call } = setup();

    expect(await call({ type: "job_unlock", requestId: id(), professionId: "farming" })).toMatchObject({
      ok: false,
      error: "insufficient_funds",
    });
    expect(await call({ type: "job_unlock", requestId: id(), professionId: "mining" })).toMatchObject({
      ok: false,
      error: "unknown_profession",
    });
    expect(await call({ type: "job_view", professionId: "mining" })).toMatchObject({ ok: false, error: "unknown_profession" });
  });

  test("pêche : la touche n'est jamais annoncée d'avance, puis on remonte et on garde la prise", async () => {
    const { data, call, economyService, fishing } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 2_000);
    await data({ type: "job_unlock", requestId: id(), professionId: "fishing" });
    await data({ type: "job_buy", requestId: id(), itemId: BAIT_ID, quantity: 2 });

    const cast = await data({ type: "job_move", action: { professionId: "fishing", move: "cast" } });

    expect(cast.result).toMatchObject({ move: "cast", baitLeft: 1 });
    expect(cast.view).toMatchObject({ professionId: "fishing", phase: "waiting", remainingMs: null });
    expect(JSON.stringify(cast.view)).not.toContain("biteAt");
    expect(await call({ type: "job_move", action: { professionId: "fishing", move: "cast" } })).toMatchObject({
      ok: false,
      error: "cast_active",
    });

    // The bite timer is the server's; the test makes it happen on its own clock.
    advance(15_000);
    expect(await fishing.bite(GUILD, ME)).not.toBeNull();

    const biting = await data({ type: "job_view", professionId: "fishing" });

    expect(biting).toMatchObject({ phase: "biting", windowMs: BITE_WINDOW_MS });
    expect(biting.professionId === "fishing" && biting.remainingMs).toBeGreaterThan(0);

    advance(MIN_REACTION_MS + 100);

    const reeled = await data({ type: "job_move", action: { professionId: "fishing", move: "reel" } });

    expect(reeled.result).toMatchObject({ move: "reel", outcome: "caught" });
    expect(reeled.result.move === "reel" && reeled.result.fish?.name).toBe("Carpe");
    expect(reeled.view).toMatchObject({ phase: "idle" });
    expect((await data({ type: "jobs" })).stock.find((stack) => stack.id === "carp")?.quantity).toBe(1);
  });

  test("pêche : remonter avant la touche perd le poisson", async () => {
    const { data, economyService } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 2_000);
    await data({ type: "job_unlock", requestId: id(), professionId: "fishing" });
    await data({ type: "job_buy", requestId: id(), itemId: BAIT_ID, quantity: 1 });
    await data({ type: "job_move", action: { professionId: "fishing", move: "cast" } });

    const reeled = await data({ type: "job_move", action: { professionId: "fishing", move: "reel" } });

    expect(reeled.result).toMatchObject({ outcome: "early", fish: null });
  });

  test("pêche : une ligne lancée depuis Discord ne se remonte pas depuis l'Activity", async () => {
    const { data, call, economyService, fishing } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 2_000);
    await data({ type: "job_unlock", requestId: id(), professionId: "fishing" });
    await data({ type: "job_buy", requestId: id(), itemId: BAIT_ID, quantity: 1 });
    await fishing.cast(GUILD, ME);

    expect(await data({ type: "job_view", professionId: "fishing" })).toMatchObject({ phase: "elsewhere" });
    expect(await call({ type: "job_move", action: { professionId: "fishing", move: "reel" } })).toMatchObject({
      ok: false,
      error: "cast_elsewhere",
    });
  });
});

describe("boutique et inventaire", () => {
  test("acheter, voir l'inventaire, utiliser et revendre", async () => {
    const { data, call, context, economyService } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 1_000);
    const item = await context.shopService.saveItem(GUILD, {
      name: "Coffre",
      description: "Un coffre.",
      kind: "consumable",
      price: 100,
      effect: { type: "money", min: 10, max: 10 },
      sellable: true,
    } as Parameters<typeof context.shopService.saveItem>[1]);

    const shop = await data({ type: "shop" });

    expect(shop.items.map((entry) => entry.name)).toContain("Coffre");

    const bought = await data({ type: "shop_buy", requestId: id(), itemId: item.id, quantity: 2 });

    expect(bought).toMatchObject({ quantity: 2, total: 200, name: "Coffre" });
    expect((await data({ type: "inventory" })).items.find((entry) => entry.id === item.id)).toMatchObject({ quantity: 2, usable: true });

    const used = await data({ type: "inventory_use", requestId: id(), itemId: item.id });

    expect(used.money).toBe(10);

    const sold = await data({ type: "inventory_sell", requestId: id(), itemId: item.id, quantity: 1 });

    expect(sold.total).toBeGreaterThan(0);
    expect(await call({ type: "shop_buy", requestId: id(), itemId: "nope", quantity: 1 })).toMatchObject({
      ok: false,
      error: "item_not_found",
    });
  });
});

describe("bourse", () => {
  test("les deux actions, achat puis vente de l'action Casino", async () => {
    const { data, economyService } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 5_000);
    const market = await data({ type: "market" });

    expect(market.stocks.map((stock) => stock.asset)).toEqual(["casino", "nasdaq"]);

    const bought = await data({ type: "market_trade", requestId: id(), asset: "casino", side: "buy", count: 5 });

    expect(bought.value).toBeGreaterThan(0);
    expect((await data({ type: "market" })).stocks[0]?.held).toBe(5);

    const sold = await data({ type: "market_trade", requestId: id(), asset: "casino", side: "sell", count: 5 });

    expect(sold.shares).toBe(5);
    expect(CASINO_SHARES).toBeGreaterThan(5);
  });

  test("le Nasdaq échange au cours lu et refuse sans cours", async () => {
    const { data, call, economyService, quotes } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 5_000);

    expect((await data({ type: "market_trade", requestId: id(), asset: "nasdaq", side: "buy", count: 2 })).shares).toBe(2);
    expect((await data({ type: "market" })).stocks[1]).toMatchObject({ held: 2, tradable: true });

    quotes.next = null;
    expect((await call({ type: "market" })).ok).toBe(true);
  });
});

describe("quêtes", () => {
  test("lecture seule : fermées par défaut, avec les textes du bot une fois ouvertes", async () => {
    const { data, progressStore } = setup();

    expect(await data({ type: "quests" })).toMatchObject({ enabled: false });

    progressStore.featureSettings.set(GUILD, { questsEnabled: true });

    const open = await data({ type: "quests" });

    expect(open.enabled).toBe(true);
    expect(open.daily).toHaveLength(3);
    expect(open.daily[0]?.name).not.toMatch(/^d_/);
    expect(open.community?.name).toBeTruthy();
  });
});

describe("tout vendre", () => {
  test("vend chaque produit une seule fois et ne repaie pas si la demande est rejouée", async () => {
    const { data, economyService } = setup();
    await economyService.grantStartingBalance(GUILD, ME, 5_000);
    await data({ type: "job_unlock", requestId: id(), professionId: "farming" });
    await data({ type: "job_buy", requestId: id(), itemId: seedIdOf("wheat"), quantity: 2 });
    await data({ type: "job_buy", requestId: id(), itemId: seedIdOf("barley"), quantity: 1 });
    await data({ type: "job_move", action: { professionId: "farming", move: "plant", cropId: "wheat" } });
    await data({ type: "job_move", action: { professionId: "farming", move: "plant", cropId: "barley" } });
    advance(31 * 60_000);
    await data({ type: "job_move", action: { professionId: "farming", move: "harvest" } });

    const requestId = id();
    const before = (await economyService.getAccount(GUILD, ME)).wallet;
    const done = await data({ type: "job_sell_all", requestId });

    expect(done.sales.map((sale) => sale.itemId).sort()).toEqual(["barley", "wheat"]);
    expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(before + done.total);
    expect((await data({ type: "job_sell_all", requestId })).total).toBe(0);
    expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(before + done.total);
  });
});
