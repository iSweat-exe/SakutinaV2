import { expect, test } from "bun:test";

import { findCommand } from "@/discord/commands/index.ts";
import { jobMarketCommand } from "@/discord/commands/job/market.ts";
import { messages } from "@/discord/messages.ts";
import { commandInteraction, createContext } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

test("/job market est enregistrée avec le rôle voulu", () => {
  expect(findCommand("job", "market")).toBe(jobMarketCommand);
  expect(jobMarketCommand.requiredRole).toBe("member");
});

test("/job market affiche le prix de chaque produit", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await jobMarketCommand.execute(command.fake, context, { role: "member" });

  expect(command.replies).toHaveLength(1);
  expect(textOf(command.replies[0])).toContain(messages.job.market.title);
  expect(textOf(command.replies[0])).toContain("Blé");
  expect(textOf(command.replies[0])).toContain("Carpe");
});
