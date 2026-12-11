import { expect, test } from "bun:test";

import { DEFAULT_MODULES, defaultSettings } from "@/domain/guilds/guild-types.ts";
import { nsfwCommands } from "@/discord/commands/nsfw/nsfw.ts";
import { GUILD, commandInteraction, createContext, isEphemeral } from "../../../support/fakes.ts";
import { nodesOf, textOf } from "../../../support/panel-text.ts";

const command = (name: string) => nsfwCommands.find((entry) => entry.definition.name === name)!;
const galleryUrls = (sent: Parameters<typeof nodesOf>[0]) =>
  nodesOf(sent).flatMap((node) => (node.items ?? []).map((item) => item.media?.url));

/** Les réglages sont lus au premier appel puis gardés : on les fixe avant. */
function open(fixture: ReturnType<typeof createContext>) {
  fixture.guildStore.settings.set(GUILD, { ...defaultSettings(GUILD), modules: { ...DEFAULT_MODULES, nsfw: true } });
}

async function run(name: string, setup: { enabled: boolean; channel?: unknown }) {
  const fixture = createContext();

  if (setup.enabled) {
    open(fixture);
  }

  const interaction = commandInteraction({ channel: setup.channel });
  await command(name).execute(interaction.fake, fixture.context, { role: "member" });

  return { ...fixture, calls: interaction.calls };
}

test("module fermé (par défaut) : refus privé, aucune image demandée", async () => {
  const { calls, nsfw } = await run("neko", { enabled: false, channel: { nsfw: true } });

  expect(calls.replies).toHaveLength(1);
  expect(isEphemeral(calls.replies[0])).toBe(true);
  expect(textOf(calls.replies[0])).toContain("pas activées");
  expect(nsfw.asked).toEqual([]);
});

test("module ouvert mais salon sans limite d'âge : refus privé", async () => {
  for (const channel of [{ nsfw: false }, undefined]) {
    const { calls, nsfw } = await run("neko", { enabled: true, channel });

    expect(isEphemeral(calls.replies[0])).toBe(true);
    expect(textOf(calls.replies[0])).toContain("limite d'âge");
    expect(nsfw.asked).toEqual([]);
  }
});

test("module ouvert, salon soumis à une limite d'âge : l'image est publiée", async () => {
  const { calls, nsfw } = await run("waifu", { enabled: true, channel: { nsfw: true } });

  expect(nsfw.asked).toEqual(["waifu"]);
  expect(calls.edits).toHaveLength(1);
  expect(isEphemeral(calls.edits[0])).toBe(false);
  expect(galleryUrls(calls.edits[0])).toEqual(["https://img.example/nsfw.png"]);
});

test("un fil suit l'étiquette de son salon parent", async () => {
  const thread = (nsfw: boolean) => ({ isThread: () => true, parent: { nsfw }, nsfw: !nsfw });

  expect((await run("neko", { enabled: true, channel: thread(true) })).nsfw.asked).toEqual(["neko"]);
  expect((await run("neko", { enabled: true, channel: thread(false) })).nsfw.asked).toEqual([]);
});

test("aucune source ne répond : message d'erreur, pas d'image", async () => {
  const fixture = createContext();
  open(fixture);
  fixture.nsfw.next = null;
  const interaction = commandInteraction({ channel: { nsfw: true } });

  await command("neko").execute(interaction.fake, fixture.context, { role: "member" });

  expect(textOf(interaction.calls.edits[0])).toContain("Aucune source");
  expect(galleryUrls(interaction.calls.edits[0])).toEqual([]);
});
