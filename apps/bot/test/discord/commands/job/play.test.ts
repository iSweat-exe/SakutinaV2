import { expect, test } from "bun:test";

import { findCommand } from "@/discord/commands/index.ts";
import { jobPlayCommand } from "@/discord/commands/job/play.ts";
import { messages } from "@/discord/messages.ts";
import { commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

test("/job play est enregistrée avec le rôle voulu", () => {
  expect(findCommand("job", "play")).toBe(jobPlayCommand);
  expect(jobPlayCommand.requiredRole).toBe("member");
});

test("/job play sans métier débloqué renvoie vers /job choose", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await jobPlayCommand.execute(command.fake, context, { role: "member" });

  expect(command.replies).toHaveLength(1);
  expect(textOf(command.replies[0])).toContain(messages.job.play.none);
  expect(isEphemeral(command.replies[0])).toBe(true);
});

test("/job play d'un métier non débloqué est refusé", async () => {
  const { context } = createContext();
  const command = commandInteraction({ strings: { profession: "fishing" } });

  await jobPlayCommand.execute(command.fake, context, { role: "member" });

  expect(textOf(command.replies[0])).toContain(messages.job.play.notUnlocked(messages.job.professions.fishing!.name));
});

test("/job play ouvre la ferme du seul métier débloqué", async () => {
  const { context, economyService } = createContext();
  const command = commandInteraction({});

  await economyService.grantStartingBalance("guild", command.fake.user.id, 1_000);
  await context.professionService.unlock("guild", command.fake.user.id, "farming", "k1");
  await jobPlayCommand.execute(command.fake, context, { role: "member" });

  expect(command.replies).toHaveLength(1);
  expect(textOf(command.replies[0])).toContain(messages.job.farm.title);
});
