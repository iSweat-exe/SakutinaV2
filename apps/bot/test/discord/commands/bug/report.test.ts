import { expect, test } from "bun:test";

import { bugReportCommand } from "@/discord/commands/bug/report.ts";
import { findCommand } from "@/discord/commands/index.ts";
import { commandInteraction, createContext } from "../../../support/fakes.ts";

test("/bug report est enregistrée avec le rôle voulu", () => {
  expect(findCommand("bug", "report")).toBe(bugReportCommand);
  expect(bugReportCommand.requiredRole).toBe("member");
});

test("/bug report ouvre le formulaire sans rien enregistrer", async () => {
  const { context, bugStore } = createContext();
  const command = commandInteraction({});

  await bugReportCommand.execute(command.fake, context, { role: "member" });

  expect(command.modals).toHaveLength(1);
  expect(command.replies).toHaveLength(0);
  expect(await bugStore.forget(command.fake.user.id)).toBe(0);
});
