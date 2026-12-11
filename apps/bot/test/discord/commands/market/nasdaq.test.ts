import { expect, test } from "bun:test";

import { findCommand } from "@/discord/commands/index.ts";
import { nasdaqBuyCommand, nasdaqCommand, nasdaqSellCommand } from "@/discord/commands/market/nasdaq.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { NASDAQ_MAX_SHARES } from "@/domain/economy/economy-rules.ts";
import { GUILD, ME, commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

const member = { role: "member" } as const;
const text = messages.market.nasdaq;

test("les trois commandes Nasdaq sont des sous-commandes de /market, ouvertes à tous", () => {
  for (const [name, command] of [
    ["nasdaq", nasdaqCommand],
    ["nasdaq-buy", nasdaqBuyCommand],
    ["nasdaq-sell", nasdaqSellCommand],
  ] as const) {
    expect(findCommand("market", name)).toBe(command);
    expect(command.requiredRole).toBe("member");
    expect(command.definition.description.length).toBeLessThanOrEqual(100);
  }

  const count = (nasdaqBuyCommand.definition.options ?? []).find((option) => option.name === "count") as {
    required?: boolean;
    min_value?: number;
    max_value?: number;
  };
  expect(count).toMatchObject({ required: true, min_value: 1, max_value: NASDAQ_MAX_SHARES });
});

test("/market nasdaq : cours, variation du jour, source et actions détenues, en privé", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await nasdaqCommand.execute(command.fake, context, member);

  const shown = textOf(command.replies[0]);
  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(shown).toContain(text.view.title);
  expect(shown).toContain("441,90");
  // 44 190 contre 43 750 : +1,01 %.
  expect(shown).toContain("+1,01");
  expect(shown).toContain("test");
  expect(shown).toContain(text.view.holding(0, NASDAQ_MAX_SHARES, formatCoins(0)));
});

test("/market nasdaq : sans aucune source, un message clair et rien d'inventé", async () => {
  const { context, quotes } = createContext();
  quotes.next = null;
  const command = commandInteraction({});

  await nasdaqCommand.execute(command.fake, context, member);

  expect(textOf(command.replies[0])).toContain(text.view.none);
});

test("/market nasdaq-buy : achète au cours réel, frais compris, la réserve encaisse", async () => {
  const { context, economyService } = createContext();
  await economyService.grantStartingBalance(GUILD, ME, 10_000);
  const reserveBefore = (await economyService.pools(GUILD)).reserve;
  const command = commandInteraction({ integers: { count: 2 } });

  await nasdaqBuyCommand.execute(command.fake, context, member);

  // 2 × 441,90 = 883,80 → 884 ; frais 1 % = 9 ; total 893.
  expect(isEphemeral(command.replies[0])).toBe(false);
  expect(textOf(command.replies[0])).toContain(text.buy.title);
  expect(await economyService.getAccount(GUILD, ME)).toMatchObject({ wallet: 10_000 - 893, nasdaqShares: 2 });
  expect((await economyService.pools(GUILD)).reserve).toBe(reserveBefore + 893);
});

test("/market nasdaq-buy : au-delà de 50 actions, refus privé et rien ne change", async () => {
  const { context, economyService } = createContext();
  await economyService.grantStartingBalance(GUILD, ME, 100_000);
  const command = commandInteraction({ integers: { count: NASDAQ_MAX_SHARES } });
  await nasdaqBuyCommand.execute(command.fake, context, member);
  const more = commandInteraction({ integers: { count: 1 } });

  await nasdaqBuyCommand.execute(more.fake, context, member);

  expect(isEphemeral(more.replies[0])).toBe(true);
  expect(textOf(more.replies[0])).toContain(messages.economy.errors.holdingLimitTitle);
  expect((await economyService.getAccount(GUILD, ME)).nasdaqShares).toBe(NASDAQ_MAX_SHARES);
});

test("/market nasdaq-buy : sans cours (sources en panne), bourse fermée et rien n'est échangé", async () => {
  const { context, economyService, quotes } = createContext();
  quotes.next = null;
  await economyService.grantStartingBalance(GUILD, ME, 10_000);
  const command = commandInteraction({ integers: { count: 1 } });

  await nasdaqBuyCommand.execute(command.fake, context, member);

  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(textOf(command.replies[0])).toContain(messages.economy.errors.marketClosedTitle);
  expect(await economyService.getAccount(GUILD, ME)).toMatchObject({ wallet: 10_000, nasdaqShares: 0 });
});

test("/market nasdaq-sell : vend au cours moins les frais, sans action refus privé", async () => {
  const { context, economyService } = createContext();
  await economyService.grantStartingBalance(GUILD, ME, 10_000);
  const none = commandInteraction({ integers: { count: 1 } });
  await nasdaqSellCommand.execute(none.fake, context, member);
  expect(isEphemeral(none.replies[0])).toBe(true);

  await nasdaqBuyCommand.execute(commandInteraction({ integers: { count: 2 } }).fake, context, member);
  const walletAfterBuy = (await economyService.getAccount(GUILD, ME)).wallet;
  const sell = commandInteraction({ integers: { count: 2 } });

  await nasdaqSellCommand.execute(sell.fake, context, member);

  // 2 × 441,90 = 883,80 → 883 ; frais 1 % = 8 ; net 875.
  expect(textOf(sell.replies[0])).toContain(text.sell.title);
  expect(await economyService.getAccount(GUILD, ME)).toMatchObject({ wallet: walletAfterBuy + 875, nasdaqShares: 0 });
});
