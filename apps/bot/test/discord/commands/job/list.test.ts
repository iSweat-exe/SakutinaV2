import { expect, test } from "bun:test";

import { findCommand } from "@/discord/commands/index.ts";
import { jobListCommand } from "@/discord/commands/job/list.ts";
import { messages } from "@/discord/messages.ts";
import { commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

test("/job list est enregistrée avec le rôle voulu", () => {
  expect(findCommand("job", "list")).toBe(jobListCommand);
  expect(jobListCommand.requiredRole).toBe("member");
});

test("/job list montre chaque métier et son prix d'accès, en privé", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await jobListCommand.execute(command.fake, context, { role: "member" });

  expect(command.replies).toHaveLength(1);
  expect(textOf(command.replies[0])).toContain(messages.job.list.title);
  expect(textOf(command.replies[0])).toContain("600 pièces");
  expect(textOf(command.replies[0])).toContain("400 pièces");
  expect(isEphemeral(command.replies[0])).toBe(true);
});
