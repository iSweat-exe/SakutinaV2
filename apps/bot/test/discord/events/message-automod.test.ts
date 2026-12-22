import { expect, test } from "bun:test";
import { MessageType, PermissionsBitField } from "discord.js";

import { messageCreate } from "@/discord/events/message-create.ts";
import { messageUpdate } from "@/discord/events/message-update.ts";
import { DEFAULT_AUTOMOD, defaultSettings, type AutomodSettings } from "@/domain/guilds/guild-types.ts";
import { GUILD, ME, createContext } from "../../support/fakes.ts";

function setup(automod: Partial<AutomodSettings>) {
  const built = createContext();
  built.guildStore.settings.set(GUILD, { ...defaultSettings(GUILD), automod: { ...DEFAULT_AUTOMOD, ...automod } });

  return built;
}

function message(content: string, over: { editedTimestamp?: number | null } = {}) {
  const calls = { deleted: 0 };
  const users = Object.assign(new Map(), { filter: () => ({ size: 0 }) });
  const fake = {
    id: "m-1",
    partial: false,
    guildId: GUILD,
    channelId: "c",
    type: MessageType.Default,
    content,
    createdAt: new Date(),
    createdTimestamp: Date.now(),
    editedTimestamp: over.editedTimestamp ?? null,
    attachments: new Map(),
    mentions: { users, repliedUser: null },
    author: { id: ME, bot: false },
    guild: { id: GUILD, name: "Serveur" },
    channel: { id: "c", isSendable: () => false, messages: { cache: new Map() } },
    member: {
      id: ME,
      guild: { ownerId: "proprio" },
      joinedTimestamp: 0,
      moderatable: false,
      permissions: new PermissionsBitField(0n),
      roles: { cache: new Map() },
    },
    inGuild: () => true,
    delete: async () => {
      calls.deleted += 1;
    },
  };

  return { fake: fake as never, calls };
}

const counted = async (context: ReturnType<typeof createContext>["context"]) =>
  (await context.activityService.totalsForMember(GUILD, ME)).messages;

test("un message refusé par l'auto-modération ne compte pour rien", async () => {
  const { context } = setup({ words: true, bannedWords: ["arnaque"] });
  const before = await counted(context);

  const refused = message("une arnaque");
  await messageCreate.execute(context, refused.fake);

  expect(refused.calls.deleted).toBe(1);
  expect(await counted(context)).toBe(before);

  await messageCreate.execute(context, message("bonjour").fake);

  expect(await counted(context)).toBe(before + 1);
});

test("modifier un message ne contourne pas l'auto-modération", async () => {
  const { context } = setup({ words: true, bannedWords: ["arnaque"] });
  const edited = message("une arnaque", { editedTimestamp: Date.now() });

  await messageUpdate.execute(context, message("bonjour").fake, edited.fake);

  expect(edited.calls.deleted).toBe(1);
});

test("un aperçu de lien ajouté par Discord n'est pas une modification", async () => {
  const { context } = setup({ words: true, bannedWords: ["arnaque"] });
  const same = message("une arnaque");

  await messageUpdate.execute(context, message("une arnaque").fake, same.fake);
  await messageUpdate.execute(context, { partial: true } as never, same.fake);

  expect(same.calls.deleted).toBe(0);
});

test("des modifications ne sont pas comptées comme du spam", async () => {
  const { context } = setup({ spam: true });
  let deleted = 0;

  for (let i = 0; i < 20; i++) {
    const edited = message("même texte", { editedTimestamp: Date.now() });
    await messageUpdate.execute(context, message(`avant ${i}`).fake, edited.fake);
    deleted += edited.calls.deleted;
  }

  expect(deleted).toBe(0);
});

test("épingler un vieux message modifié, absent du cache, ne le repunit pas", async () => {
  const { context } = setup({ words: true, bannedWords: ["arnaque"] });
  const old = message("une arnaque", { editedTimestamp: Date.now() - 3_600_000 });

  await messageUpdate.execute(context, { partial: true } as never, old.fake);

  expect(old.calls.deleted).toBe(0);
});
