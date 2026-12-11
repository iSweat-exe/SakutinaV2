import { expect, test } from "bun:test";

import { desCommand } from "@/discord/commands/casino/des.ts";
import { pokerCommand } from "@/discord/commands/casino/poker.ts";
import { findCommand } from "@/discord/commands/index.ts";
import { GUILD, ME, commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

const member = { role: "member" } as const;

async function funded() {
  const setup = createContext();
  await setup.economyService.grantStartingBalance(GUILD, ME, 1_000);

  return { ...setup, wallet: async () => (await setup.economyService.getAccount(GUILD, ME)).wallet };
}

test("des et poker sont des sous-commandes de /casino", () => {
  expect(findCommand("casino", "des")).toBe(desCommand);
  expect(findCommand("casino", "poker")).toBe(pokerCommand);
});

test("/casino des : un double 3 paie le pari « Double » ×5,7, mise comprise", async () => {
  const { context, rng, wallet } = await funded();
  rng.next = () => 2.5 / 6; // both dice land on 3
  const command = commandInteraction({ integers: { bet: 100 }, strings: { spot: "double" } });

  await desCommand.execute(command.fake, context, member);

  expect(textOf(command.replies[0])).toContain("total **6**");
  expect(await wallet()).toBe(1_470);
});

test("/casino des : un pari manqué perd la mise", async () => {
  const { context, rng, wallet } = await funded();
  rng.next = () => 0; // 1 + 1
  const command = commandInteraction({ integers: { bet: 100 }, strings: { spot: "over" } });

  await desCommand.execute(command.fake, context, member);

  expect(await wallet()).toBe(900);
});

test("/casino des : une mise au-dessus du plafond du pari est refusée sans tirage", async () => {
  const { context, wallet } = await funded();
  const command = commandInteraction({ integers: { bet: 500 }, strings: { spot: "t2" } });

  await desCommand.execute(command.fake, context, member);

  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(await wallet()).toBe(1_000);
});

test("/casino poker : le résultat règle la mise ; gagné ×1,9, perdu 0, jamais plus", async () => {
  const { context, wallet } = await funded();
  const command = commandInteraction({ integers: { bet: 100 } });

  await pokerCommand.execute(command.fake, context, member);

  expect([900, 1_000, 1_090]).toContain(await wallet());
  expect(textOf(command.replies[0])).toContain("Banque");
});
