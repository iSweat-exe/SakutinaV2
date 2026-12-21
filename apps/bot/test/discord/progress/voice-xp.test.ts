import { expect, test } from "bun:test";
import { ChannelType } from "discord.js";

import { createVoiceXpRunner } from "@/discord/progress/voice-xp.ts";

const voice = (guildId: string, humans: number) => {
  const members = new Map(
    Array.from({ length: humans }, (_, i) => [
      `${guildId}-m${i}`,
      { id: `${guildId}-m${i}`, user: { bot: false }, voice: { deaf: false } },
    ]),
  );
  const channel = { id: "v", type: ChannelType.GuildVoice, members };

  return [guildId, { id: guildId, afkChannelId: null, channels: { cache: new Map([["v", channel]]) } }] as const;
};

function runner(guilds: ReturnType<typeof voice>[], failing: string) {
  const asked: string[] = [];
  const paid: string[] = [];
  let running = 0;
  let peak = 0;
  const run = createVoiceXpRunner({
    client: { guilds: { cache: new Map(guilds) } } as never,
    progressService: {
      settings: async (guildId: string) => {
        asked.push(guildId);

        if (guildId === failing) throw new Error("broken");

        return { enabled: true };
      },
      note: () => undefined,
      autoXp: async (_guildId: string, memberId: string) => {
        peak = Math.max(peak, (running += 1));
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        paid.push(memberId);
      },
    } as never,
  });

  return { run, asked, paid, peak: () => peak };
}

test("un serveur en échec n'empêche pas les autres, et les membres sont servis en parallèle", async () => {
  const { run, paid, peak } = runner([voice("casse", 2), voice("ok", 30)], "casse");

  await run();

  expect(paid).toHaveLength(30);
  expect(peak()).toBeGreaterThan(1);
});

test("un serveur sans personne en vocal ne coûte aucune requête", async () => {
  const { run, asked } = runner([voice("vide", 0), voice("seul", 1), voice("occupé", 2)], "");

  await run();

  expect(asked).toEqual(["occupé"]);
});
