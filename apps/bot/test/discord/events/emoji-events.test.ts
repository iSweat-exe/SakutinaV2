import { Events } from "discord.js";
import { expect, test } from "bun:test";

import { emojiCreate } from "@/discord/events/emoji-create.ts";
import { emojiDelete } from "@/discord/events/emoji-delete.ts";
import { emojiUpdate } from "@/discord/events/emoji-update.ts";
import { events } from "@/discord/events/index.ts";

test("les trois événements d'emoji sont enregistrés, sur les bons événements Discord", () => {
  expect(events).toContain(emojiCreate);
  expect(events).toContain(emojiUpdate);
  expect(events).toContain(emojiDelete);
  expect([emojiCreate.name, emojiUpdate.name, emojiDelete.name]).toEqual([
    Events.GuildEmojiCreate,
    Events.GuildEmojiUpdate,
    Events.GuildEmojiDelete,
  ]);
});
