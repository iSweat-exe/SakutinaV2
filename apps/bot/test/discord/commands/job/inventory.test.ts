import { expect, test } from "bun:test";

import { findCommand } from "@/discord/commands/index.ts";
import { jobInventoryCommand } from "@/discord/commands/job/inventory.ts";
import { messages } from "@/discord/messages.ts";
import { commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

test("/job inventory est enregistrée avec le rôle voulu", () => {
  expect(findCommand("job", "inventory")).toBe(jobInventoryCommand);
  expect(jobInventoryCommand.requiredRole).toBe("member");
});

test("/job inventory vide invite à débloquer un métier", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await jobInventoryCommand.execute(command.fake, context, { role: "member" });

  expect(command.replies).toHaveLength(1);
  expect(textOf(command.replies[0])).toContain(messages.job.inventory.empty);
  expect(isEphemeral(command.replies[0])).toBe(true);
});

test("/job inventory liste les ressources avec leur valeur", async () => {
  const { context, economyService, professionStore } = createContext();
  const command = commandInteraction({});

  await economyService.grantStartingBalance("guild", command.fake.user.id, 1_000);
  await context.professionService.unlock("guild", command.fake.user.id, "fishing", "k1");
  await professionStore.act("guild", command.fake.user.id, new Date(), () => ({
    writes: { inventory: [{ itemId: "carp", delta: 3 }] },
    result: null,
  }));
  await jobInventoryCommand.execute(command.fake, context, { role: "member" });

  expect(textOf(command.replies[0])).toContain("Carpe");
});
