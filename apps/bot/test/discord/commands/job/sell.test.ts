import { expect, test } from "bun:test";

import { findCommand } from "@/discord/commands/index.ts";
import { jobSellCommand } from "@/discord/commands/job/sell.ts";
import { commandInteraction, createContext } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

test("/job sell est enregistrée avec le rôle voulu", () => {
  expect(findCommand("job", "sell")).toBe(jobSellCommand);
  expect(jobSellCommand.requiredRole).toBe("member");
});

test("/job sell sans stock est refusée, sans rien créditer", async () => {
  const { context, economyService } = createContext();
  const command = commandInteraction({ strings: { item: "carp" } });

  await economyService.grantStartingBalance("guild", command.fake.user.id, 1_000);
  await context.professionService.unlock("guild", command.fake.user.id, "fishing", "k1");
  const before = await economyService.pools("guild");

  await jobSellCommand.execute(command.fake, context, { role: "member" });

  expect(command.replies).toHaveLength(1);
  expect((await economyService.pools("guild")).reserve).toBe(before.reserve);
});

test("/job sell vend tout le stock au prix du marché et le paie depuis la réserve", async () => {
  const { context, economyService, professionStore } = createContext();
  const command = commandInteraction({ strings: { item: "carp" } });

  await economyService.grantStartingBalance("guild", command.fake.user.id, 1_000);
  await context.professionService.unlock("guild", command.fake.user.id, "fishing", "k1");
  await professionStore.act("guild", command.fake.user.id, new Date(), () => ({
    writes: { inventory: [{ itemId: "carp", delta: 4 }] },
    result: null,
  }));
  const before = await economyService.pools("guild");

  await jobSellCommand.execute(command.fake, context, { role: "member" });

  expect(textOf(command.replies[0])).toContain("Carpe");
  expect((await economyService.pools("guild")).reserve).toBeLessThan(before.reserve);
  expect((await context.professionService.inventory("guild", command.fake.user.id)).stacks).toHaveLength(0);
});
