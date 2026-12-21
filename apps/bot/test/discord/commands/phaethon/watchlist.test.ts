import { expect, spyOn, test } from "bun:test";

import { watchlistCommand } from "@/discord/commands/phaethon/watchlist.ts";
import { findCommand } from "@/discord/commands/index.ts";
import { messages } from "@/discord/messages.ts";
import { TRUST_LOW_BELOW } from "@/domain/phaethon/phaethon-rules.ts";
import { commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

test("/phaethon watchlist est enregistrée avec le rôle voulu", () => {
  expect(findCommand("phaethon", "watchlist")).toBe(watchlistCommand);
  expect(watchlistCommand.requiredRole).toBe("admin");
});

test("/phaethon watchlist le dit quand personne n'est sous le seuil", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await watchlistCommand.execute(command.fake, context, { role: "admin" });

  expect(command.replies).toHaveLength(1);
  expect(textOf(command.replies[0])).toContain(messages.phaethon.watchlist.empty(TRUST_LOW_BELOW));
  expect(isEphemeral(command.replies[0])).toBe(true);
});

test("/phaethon watchlist liste les membres sous le seuil, du moins fiable au plus fiable", async () => {
  const { context } = createContext();
  const command = commandInteraction({});
  const guildId = command.fake.guildId ?? "g";
  const record = (memberId: string, score: number) => ({
    guildId,
    memberId,
    score,
    profile: "chameleon" as const,
    secondary: null,
    confidence: 90,
    traits: { activity: 0, voice: 0, social: 0, regularity: 0, night: 0, stability: 0, reaction: 0, media: 0, verbosity: 0, burst: 0 },
    factors: [{ id: "identity-unstable" as const, points: -20 }],
    computedAt: new Date(),
  });

  spyOn(context.phaethonService, "lowTrust").mockResolvedValue([record("aaa", 5), record("bbb", 20)]);
  await watchlistCommand.execute(command.fake, context, { role: "admin" });

  const text = textOf(command.replies[0]);
  expect(text).toContain("<@aaa>");
  expect(text).toContain("<@bbb>");
  expect(text).not.toContain("<@ccc>");
  expect(text.indexOf("<@aaa>")).toBeLessThan(text.indexOf("<@bbb>"));
});
