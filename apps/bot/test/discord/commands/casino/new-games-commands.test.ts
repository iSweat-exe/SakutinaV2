import { expect, test } from "bun:test";

import { diceCommand } from "@/discord/commands/casino/dice.ts";
import { plinkoCommand } from "@/discord/commands/casino/plinko.ts";
import { wheelCommand } from "@/discord/commands/casino/wheel.ts";
import { findCommand } from "@/discord/commands/index.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { BET_CEILING, MIN_BET, WORST_NET, defaultCasinoSettings } from "@/domain/casino/casino-rules.ts";
import { MAX_CHANCE, MIN_CHANCE } from "@/domain/casino/dice.ts";
import { defaultSettings } from "@/domain/guilds/guild-types.ts";
import { GUILD, ME, commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

const text = messages.casino;
const member = { role: "member" } as const;

async function funded(funds = 1_000) {
  const setup = createContext();
  await setup.economyService.grantStartingBalance(GUILD, ME, funds);

  return { ...setup, wallet: async () => (await setup.economyService.getAccount(GUILD, ME)).wallet, casino: async () => (await setup.economyService.pools(GUILD)).casino };
}

test("dés, roue et plinko sont des sous-commandes de /casino, ouvertes à tous, avec une mise bornée", () => {
  for (const [name, command] of [["dice", diceCommand], ["wheel", wheelCommand], ["plinko", plinkoCommand]] as const) {
    expect(findCommand("casino", name)).toBe(command);
    expect(command.requiredRole).toBe("member");
    expect(command.definition.description.length).toBeLessThanOrEqual(100);

    const bet = (command.definition.options ?? []).find((option) => option.name === "bet") as { required?: boolean; min_value?: number; max_value?: number };
    expect(bet).toMatchObject({ required: true, min_value: MIN_BET, max_value: BET_CEILING });
  }

  const chance = (diceCommand.definition.options ?? []).find((option) => option.name === "chance") as { min_value?: number; max_value?: number };
  expect(chance).toMatchObject({ min_value: MIN_CHANCE, max_value: MAX_CHANCE });
});

test("/casino dice : à 50 % « moins », un dé de 20 gagne 97 % du multiple équitable ; le casino paie, le joueur est crédité", async () => {
  const { context, rng, wallet, casino } = await funded();
  const fundBefore = await casino();
  rng.next = () => 0.19; // dé = 20
  const command = commandInteraction({ integers: { bet: 100, chance: 50 }, strings: { side: "under" } });

  await diceCommand.execute(command.fake, context, member);

  const shown = textOf(command.replies[0]);
  expect(shown).toContain(text.dice.title);
  expect(shown).toContain("**20**");
  // 100 × 97 / 50 = 194 : gain net 94.
  expect(shown).toContain(`+${formatCoins(94)}`);
  expect(await wallet()).toBe(1_094);
  expect(await casino()).toBe(fundBefore - 94);
});

test("/casino dice : un dé perdu va au casino ; « plus » compte à partir de 100 − chance", async () => {
  const { context, rng, wallet, casino } = await funded();
  const fundBefore = await casino();
  rng.next = () => 0.5; // dé = 51
  const lost = commandInteraction({ integers: { bet: 100, chance: 10 }, strings: { side: "over" } });

  await diceCommand.execute(lost.fake, context, member);
  expect(textOf(lost.replies[0])).toContain(`−${formatCoins(100)}`);
  expect(await wallet()).toBe(900);
  expect(await casino()).toBeGreaterThan(fundBefore);

  rng.next = () => 0.95; // dé = 96 > 90
  const won = commandInteraction({ integers: { bet: 100, chance: 10 }, strings: { side: "over" } });
  await diceCommand.execute(won.fake, context, member);
  expect(textOf(won.replies[0])).toContain(`+${formatCoins(870)}`);
});

test("/casino dice : une chance hors de 10-90 est refusée avant tout tirage, rien n'est écrit", async () => {
  const { context, rng, wallet } = await funded();
  let drawn = 0;
  rng.next = () => (drawn += 1, 0.5);

  for (const chance of [9, 91]) {
    const command = commandInteraction({ integers: { bet: 100, chance }, strings: { side: "under" } });
    await diceCommand.execute(command.fake, context, member);
    expect(isEphemeral(command.replies[0])).toBe(true);
  }

  expect(drawn).toBe(0);
  expect(await wallet()).toBe(1_000);
});

test("/casino wheel : chaque case paie son multiple, arrondi à l'inférieur", async () => {
  const { context, rng, wallet } = await funded();
  rng.next = () => 11.5 / 20; // case 11 : ×5
  const jackpotLike = commandInteraction({ integers: { bet: 100 } });

  await wheelCommand.execute(jackpotLike.fake, context, member);
  expect(textOf(jackpotLike.replies[0])).toContain("×5");
  expect(textOf(jackpotLike.replies[0])).toContain(`+${formatCoins(400)}`);
  expect(await wallet()).toBe(1_400);

  rng.next = () => 3.5 / 20; // case 3 : ×0,5
  const half = commandInteraction({ integers: { bet: 11 } });
  await wheelCommand.execute(half.fake, context, member);
  // 11 × 0,5 = 5,5 → 5 : on perd 6.
  expect(textOf(half.replies[0])).toContain(`−${formatCoins(6)}`);
  expect(await wallet()).toBe(1_394);
});

test("/casino wheel : une case qui rend la mise est une égalité, rien n'est écrit", async () => {
  const { context, rng, wallet } = await funded();
  rng.next = () => 4.5 / 20; // case 4 : ×1
  const command = commandInteraction({ integers: { bet: 100 } });

  await wheelCommand.execute(command.fake, context, member);

  expect(textOf(command.replies[0])).toContain(text.even);
  expect(await wallet()).toBe(1_000);
});

test("/casino plinko : le risque choisi décide de la case, le gain est payé par le casino", async () => {
  const { context, rng, wallet } = await funded();
  rng.next = () => 0.1; // toujours à gauche : case 1, extrémité
  const command = commandInteraction({ integers: { bet: 100 }, strings: { risk: "high" } });

  await plinkoCommand.execute(command.fake, context, member);

  const shown = textOf(command.replies[0]);
  expect(shown).toContain(text.plinko.title);
  expect(shown).toContain("×20");
  expect(shown).toContain(`+${formatCoins(1_900)}`);
  expect(await wallet()).toBe(2_900);
});

test("/casino plinko : le centre perd en risque élevé, rend la moitié en risque faible", async () => {
  const { context, rng, wallet } = await funded();
  const turns = [0.1, 0.9];
  let step = 0;
  rng.next = () => turns[step++ % 2]!; // quatre à droite, quatre à gauche : case centrale

  const high = commandInteraction({ integers: { bet: 100 }, strings: { risk: "high" } });
  await plinkoCommand.execute(high.fake, context, member);
  expect(textOf(high.replies[0])).toContain(`−${formatCoins(80)}`);
  expect(await wallet()).toBe(920);

  step = 0;
  const low = commandInteraction({ integers: { bet: 100 }, strings: { risk: "low" } });
  await plinkoCommand.execute(low.fake, context, member);
  expect(textOf(low.replies[0])).toContain(`−${formatCoins(50)}`);
});

test("les nouveaux jeux respectent les réglages du serveur : fermés ils sont refusés, la mise maximale s'applique", async () => {
  const { context, guildStore, wallet } = await funded();
  guildStore.settings.set(GUILD, {
    ...defaultSettings(GUILD),
    casino: { ...defaultCasinoSettings(), dice: { enabled: false, maxBet: 500 }, wheel: { enabled: true, maxBet: 50 } },
  });

  const closed = commandInteraction({ integers: { bet: 100, chance: 50 }, strings: { side: "under" } });
  await diceCommand.execute(closed.fake, context, member);
  expect(textOf(closed.replies[0])).toContain(messages.economy.errors.gameClosedTitle);
  expect(textOf(closed.replies[0])).toContain(text.dice.title);

  const tooHigh = commandInteraction({ integers: { bet: 51 } });
  await wheelCommand.execute(tooHigh.fake, context, member);
  expect(textOf(tooHigh.replies[0])).toContain(messages.economy.errors.betLimitsTitle);
  expect(await wallet()).toBe(1_000);
});

test("la mise est limitée par le pire gain du jeu : le casino doit pouvoir payer, sinon refus (casino_limit)", async () => {
  const { context, guildStore, wallet } = await funded(1_000_000);
  guildStore.settings.set(GUILD, {
    ...defaultSettings(GUILD),
    casino: { ...defaultCasinoSettings(), plinko: { enabled: true, maxBet: 100_000 }, wheel: { enabled: true, maxBet: 100_000 } },
  });
  const before = await wallet();
  // Compte du casino d'un serveur neuf : 100 000. Plinko (pire gain 19) : 20 % = 20 000 / 19 = 1 052, plafonné à 1 % = 1 000.
  const tooMuch = commandInteraction({ integers: { bet: 1_001 }, strings: { risk: "high" } });
  await plinkoCommand.execute(tooMuch.fake, context, member);
  expect(textOf(tooMuch.replies[0])).toContain(messages.economy.errors.casinoLimitTitle);
  expect(WORST_NET.plinko).toBe(19);
  expect(await wallet()).toBe(before);

  const fine = commandInteraction({ integers: { bet: 1_000 }, strings: { risk: "low" } });
  await plinkoCommand.execute(fine.fake, context, member);
  expect(textOf(fine.replies[0])).not.toContain(messages.economy.errors.casinoLimitTitle);
});

test("la même interaction rejouée n'écrit pas deux fois", async () => {
  const { context, rng, wallet } = await funded();
  rng.next = () => 0.19;
  const command = commandInteraction({ id: "meme-interaction", integers: { bet: 100, chance: 50 }, strings: { side: "under" } });

  await diceCommand.execute(command.fake, context, member);
  const again = commandInteraction({ id: "meme-interaction", integers: { bet: 100, chance: 50 }, strings: { side: "under" } });
  await diceCommand.execute(again.fake, context, member);

  expect(await wallet()).toBe(1_094);
  expect(isEphemeral(again.replies[0])).toBe(true);
});
