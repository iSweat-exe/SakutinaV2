import { expect, test } from "bun:test";

import { events } from "@/discord/events/index.ts";
import { channelDelete } from "@/discord/events/channel-delete.ts";

test("channelDelete est enregistré dans la liste des événements", () => {
  expect(events).toContain(channelDelete);
});

test("channelDelete recalcule la liste des salons du serveur, jamais pour un message privé", async () => {
  const scheduled: string[] = [];
  const released: string[] = [];
  const context = {
    guildSync: { schedule: (guild: { id: string }) => scheduled.push(guild.id) },
    communityService: { releaseTempVoice: async (id: string) => released.push(id) },
  } as never;
  const guildChannel = { id: "texte", guild: { id: "g1" }, isDMBased: () => false, isVoiceBased: () => false } as never;
  const voice = { id: "vocal", guild: { id: "g1" }, isDMBased: () => false, isVoiceBased: () => true } as never;
  const dm = { isDMBased: () => true } as never;
  const run = channelDelete.execute as (...args: unknown[]) => Promise<void>;

  await run(context, guildChannel);
  await run(context, dm);
  expect(scheduled).toEqual(["g1"]);
  // Un vocal supprimé à la main n'est plus suivi comme vocal temporaire ; un salon textuel ne touche à rien.
  expect(released).toEqual([]);

  await run(context, voice);
  expect(released).toEqual(["vocal"]);
});
