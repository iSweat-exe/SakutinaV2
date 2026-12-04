import { expect, test } from "bun:test";

import { xpCommand } from "@/discord/commands/tracking/xp.ts";
import { messages } from "@/discord/messages.ts";
import { GUILD, ME, OTHER, commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

const text = messages.events.xpCommand;

test("/me xp sans XP : un message pour savoir comment en gagner, visible de soi seul", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await xpCommand.execute(command.fake, context, { role: "member" });

  expect(textOf(command.replies[0])).toContain(text.none);
  expect(isEphemeral(command.replies[0])).toBe(true);
});

test("/me xp : niveau, progression, total et rang sur ce serveur", async () => {
  const { context, communityService } = createContext();
  await communityService.addXp(GUILD, ME, 250);
  await communityService.addXp(GUILD, OTHER, 900);
  const command = commandInteraction({});

  await xpCommand.execute(command.fake, context, { role: "member" });

  const shown = textOf(command.replies[0]);
  expect(shown).toContain(text.level(1));
  expect(shown).toContain(text.total(250));
  expect(shown).toContain(text.next(150, 300, 2));
  expect(shown).toContain(text.rank(2));
  expect(isEphemeral(command.replies[0])).toBe(true);
});

test("/me forget efface l'XP du membre sur ce serveur, pas celle des autres", async () => {
  const { communityService } = createContext();
  await communityService.addXp(GUILD, ME, 250);
  await communityService.addXp(GUILD, OTHER, 90);
  await communityService.addXp("autre", ME, 40);

  await communityService.forget(GUILD, ME);

  expect(await communityService.xp(GUILD, ME)).toBeNull();
  expect(await communityService.xp(GUILD, OTHER)).not.toBeNull();
  expect(await communityService.xp("autre", ME)).not.toBeNull();
});
