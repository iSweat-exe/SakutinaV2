import { expect, test } from "bun:test";

import { jobChooseCommand } from "@/discord/commands/job/choose.ts";
import { findCommand } from "@/discord/commands/index.ts";
import { messages } from "@/discord/messages.ts";
import { commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

test("/job choose est enregistrée avec le rôle voulu", () => {
  expect(findCommand("job", "choose")).toBe(jobChooseCommand);
  expect(jobChooseCommand.requiredRole).toBe("member");
});

test("/job choose demande confirmation avant de débloquer, sans rien débiter", async () => {
  const { context, economyService } = createContext();

  await economyService.grantStartingBalance("guild", "me", 1_000);
  const command = commandInteraction({ strings: { profession: "farming" } });

  await jobChooseCommand.execute(command.fake, context, { role: "member" });

  expect(command.replies).toHaveLength(1);
  expect(textOf(command.replies[0])).toContain(messages.job.professions.farming!.name);
  expect(isEphemeral(command.replies[0])).toBe(true);
  expect((await context.professionService.overview("guild", command.fake.user.id)).some((entry) => entry.unlocked)).toBe(false);
});

test("/job choose sur un métier déjà débloqué l'indique", async () => {
  const { context, economyService } = createContext();
  const command = commandInteraction({ strings: { profession: "farming" } });

  await economyService.grantStartingBalance("guild", command.fake.user.id, 1_000);
  await context.professionService.unlock("guild", command.fake.user.id, "farming", "k1");
  await jobChooseCommand.execute(command.fake, context, { role: "member" });

  expect(textOf(command.replies[0])).toContain("déjà débloqué");
});
