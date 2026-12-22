import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { expect, test } from "bun:test";

import { birthdayRemoveCommand, birthdaySetCommand, birthdayViewCommand } from "@/discord/commands/birthday/birthday.ts";
import { giveawayCancelCommand, giveawayEndCommand, giveawayStartCommand } from "@/discord/commands/giveaway/giveaway.ts";
import { starboardOffCommand, starboardSetCommand } from "@/discord/commands/starboard/starboard.ts";
import { stickyRemoveCommand, stickySetCommand } from "@/discord/commands/sticky/sticky.ts";
import { giveawayComponents } from "@/discord/components/giveaway.ts";
import { createBirthdayRunner } from "@/discord/engagement/birthdays.ts";
import { createGiveawayRunner } from "@/discord/engagement/giveaway-runner.ts";
import { bumpSticky } from "@/discord/engagement/sticky.ts";
import { messages } from "@/discord/messages.ts";
import { parseId } from "@/discord/components/custom-id.ts";
import { MemoryEngagementStore } from "@/database/in-memory/memory-engagement-store.ts";
import { EngagementService } from "@/domain/engagement/engagement-service.ts";
import {
  GUILD,
  ME,
  OTHER,
  buttonInteraction,
  commandInteraction,
  createContext,
  isEphemeral,
  user,
  type Sent,
} from "../../support/fakes.ts";
import { textOf } from "../../support/panel-text.ts";

const text = messages.engagement;
const CHANNEL = "salon";

/** Un salon où le bot peut écrire ; `sent` garde ce qu'il a publié, `deleted` ce qu'il a supprimé. */
function server(writable = true) {
  const sent: Sent[] = [];
  const deleted: string[] = [];
  const edited: { id: string; payload: Sent }[] = [];
  const channel = {
    id: CHANNEL,
    isSendable: () => true,
    isTextBased: () => true,
    permissionsFor: () => ({ has: () => writable }),
    send: async (payload: Sent) => {
      sent.push(payload);

      return { id: `message-${sent.length}` };
    },
    messages: {
      delete: async (id: string) => void deleted.push(id),
      edit: async (id: string, payload: Sent) => void edited.push({ id, payload }),
    },
  };
  const guild = { id: GUILD, members: { me: {} }, channels: { cache: new Map([[CHANNEL, channel]]) }, roles: { cache: new Map() } };

  return { guild, channel, sent, deleted, edited };
}

test("/sticky set publie le message et le retient ; il est remis en bas après un message, au plus toutes les 5 s", async () => {
  const { context, engagementService } = createContext();
  const room = server();
  const call = commandInteraction({ strings: { text: "Lisez les règles\\nmerci" }, guild: room.guild, channel: room.channel });

  (call.fake.options as unknown as { getChannel: () => unknown }).getChannel = () => ({ id: CHANNEL });
  await stickySetCommand.execute(call.fake, context, { role: "admin" });

  expect(isEphemeral(call.replies[0])).toBe(true);
  expect(room.sent).toHaveLength(1);
  expect(textOf(room.sent[0])).toContain("Lisez les règles\nmerci");
  expect((await engagementService.stickyFor(GUILD, CHANNEL))?.lastMessageId).toBe("message-1");

  const message = { guildId: GUILD, channelId: CHANNEL, channel: room.channel } as never;

  await bumpSticky(context, message);
  expect(room.deleted).toEqual(["message-1"]);
  expect(room.sent).toHaveLength(2);

  await bumpSticky(context, message);
  expect(room.sent).toHaveLength(2);
});

test("/sticky set refuse un salon où le bot ne peut pas écrire ; /sticky remove supprime la dernière copie", async () => {
  const { context, engagementService } = createContext();
  const closed = server(false);
  const refused = commandInteraction({ strings: { text: "x" }, guild: closed.guild });

  (refused.fake.options as unknown as { getChannel: () => unknown }).getChannel = () => ({ id: CHANNEL });
  await stickySetCommand.execute(refused.fake, context, { role: "admin" });
  expect(textOf(refused.replies[0])).toContain(text.sticky.missingPermission(`<#${CHANNEL}>`));
  expect(await engagementService.stickyFor(GUILD, CHANNEL)).toBeNull();

  await engagementService.setSticky(GUILD, CHANNEL, "texte");
  await engagementService.recordStickyPost(GUILD, CHANNEL, "last");
  const open = server();
  const removal = commandInteraction({ guild: open.guild });

  (removal.fake.options as unknown as { getChannel: () => unknown }).getChannel = () => ({ id: CHANNEL });
  await stickyRemoveCommand.execute(removal.fake, context, { role: "admin" });
  expect(open.deleted).toEqual(["last"]);
  await stickyRemoveCommand.execute(removal.fake, context, { role: "admin" });
  expect(textOf(removal.replies[1])).toContain(text.sticky.removeMissing(`<#${CHANNEL}>`));
});

test("/birthday : enregistrer, relire, refuser une date impossible, effacer", async () => {
  const { context } = createContext();
  const set = commandInteraction({ integers: { month: 7, day: 14 } });

  await birthdaySetCommand.execute(set.fake, context, { role: "member" });
  expect(textOf(set.replies[0])).toContain("14 juillet");

  const impossible = commandInteraction({ integers: { month: 2, day: 30 } });

  await birthdaySetCommand.execute(impossible.fake, context, { role: "member" });
  expect(textOf(impossible.replies[0])).toContain(text.birthday.invalid);

  const view = commandInteraction({ users: { member: user(ME, "Moi") } });

  await birthdayViewCommand.execute(view.fake, context, { role: "member" });
  expect(textOf(view.replies[0])).toContain("14 juillet");

  const other = commandInteraction({ users: { member: user(OTHER, "Autre") } });

  await birthdayViewCommand.execute(other.fake, context, { role: "member" });
  expect(textOf(other.replies[0])).toContain(text.birthday.memberNone(`<@${OTHER}>`));

  const remove = commandInteraction({});

  await birthdayRemoveCommand.execute(remove.fake, context, { role: "member" });
  await birthdayRemoveCommand.execute(remove.fake, context, { role: "member" });
  expect(textOf(remove.replies[0])).toContain(text.birthday.removeDone);
  expect(textOf(remove.replies[1])).toContain(text.birthday.removeMissing);
});

test("le lanceur d'anniversaires annonce une fois par jour, donne le rôle puis le retire le lendemain", async () => {
  let now = new Date("2026-12-19T10:00:00Z");
  const service = new EngagementService(
    new MemoryEngagementStore(),
    { pools: async () => ({ reserve: 0 }) as never, payReward: async () => 0 },
    () => now,
  );
  const room = server();
  const added: string[] = [];
  const removed: string[] = [];
  const member = {
    roles: { add: async (role: { id: string }) => void added.push(role.id), remove: async (role: string) => void removed.push(role) },
  };
  const guild = {
    ...room.guild,
    members: { me: { permissions: { has: (flag: bigint) => flag === PermissionFlagsBits.ManageRoles } }, fetch: async () => member },
    roles: { cache: new Map([["role", { id: "role", editable: true, permissions: new PermissionsBitField(0n), guild: { id: GUILD } }]]) },
  };
  const run = createBirthdayRunner({ guilds: { cache: new Map([[GUILD, guild]]) } } as never, service, () => now);

  await service.configureBirthdays(GUILD, CHANNEL, "role");
  await service.setBirthday(GUILD, ME, 12, 19, 2000);
  await service.setBirthday(GUILD, OTHER, 6, 1, null);

  expect(await run()).toBe(1);
  expect(await run()).toBe(0);
  expect(room.sent).toHaveLength(1);
  expect(textOf(room.sent[0])).toContain("26 ans");
  expect(added).toEqual(["role"]);

  now = new Date("2026-12-20T00:10:00Z");
  await run();
  expect(removed).toEqual(["role"]);
  await run();
  expect(removed).toEqual(["role"]);
});

test("sans salon réglé, l'anniversaire est marqué sans rien publier", async () => {
  const now = new Date("2026-12-19T10:00:00Z");
  const service = new EngagementService(
    new MemoryEngagementStore(),
    { pools: async () => ({ reserve: 0 }) as never, payReward: async () => 0 },
    () => now,
  );
  const room = server();
  const guild = { ...room.guild, members: { me: {}, fetch: async () => ({ roles: {} }) } };
  const run = createBirthdayRunner({ guilds: { cache: new Map([[GUILD, guild]]) } } as never, service, () => now);

  await service.setBirthday(GUILD, ME, 12, 19, null);
  await run();
  expect(room.sent).toHaveLength(0);
  expect(await service.dueBirthdays()).toEqual([]);
});

test("giveaway : lancer, participer par bouton, terminer, annoncer les gagnants", async () => {
  const { context, engagementService } = createContext();
  const room = server();
  const start = commandInteraction({
    strings: { prize: "Un badge rare", duration: "2h" },
    integers: { winners: 1 },
    guild: room.guild,
    channel: room.channel,
    channelId: CHANNEL,
  });

  await giveawayStartCommand.execute(start.fake, context, { role: "admin" });
  expect(textOf(start.replies[0])).toContain(text.giveaway.startDone(`<#${CHANNEL}>`));
  expect(textOf(room.sent[0])).toContain("Un badge rare");

  const [giveaway] = await engagementService.giveawaysForCompletion(GUILD, "open");

  if (!giveaway) {
    throw new Error("giveaway not started");
  }

  expect(giveaway.messageId).toBe("message-1");

  const id = parseId(`gv:join:x:${giveaway.id}`);
  const click = buttonInteraction({ as: user(OTHER, "Autre") });

  if (!id) {
    throw new Error("bad id");
  }

  await giveawayComponents.handle(click.fake, context, id, { role: "member" });
  expect(textOf(click.calls.replies[0])).toContain(text.giveaway.entered);

  const end = commandInteraction({ strings: { giveaway: giveaway.id }, guild: room.guild });
  const client = { channels: { fetch: async () => room.channel } };

  (end.fake as unknown as { client: unknown }).client = client;
  await giveawayEndCommand.execute(end.fake, context, { role: "admin" });
  expect(textOf(end.replies[0])).toContain(text.giveaway.endDone);
  expect(room.edited[0]?.id).toBe("message-1");
  expect(textOf(room.sent.at(-1))).toContain(text.giveaway.announce([OTHER], "Un badge rare"));

  const again = commandInteraction({ strings: { giveaway: giveaway.id }, guild: room.guild });

  await giveawayEndCommand.execute(again.fake, context, { role: "admin" });
  expect(textOf(again.replies[0])).toContain(text.giveaway.closed);
});

test("giveaway : une durée illisible est refusée ; annuler un giveaway ouvert le ferme", async () => {
  const { context, engagementService } = createContext();
  const room = server();
  const bad = commandInteraction({
    strings: { prize: "x", duration: "bientôt" },
    guild: room.guild,
    channel: room.channel,
    channelId: CHANNEL,
  });

  await giveawayStartCommand.execute(bad.fake, context, { role: "admin" });
  expect(textOf(bad.replies[0])).toContain(text.giveaway.duration);
  expect(room.sent).toHaveLength(0);

  const giveaway = await engagementService.startGiveaway({
    guildId: GUILD,
    channelId: CHANNEL,
    hostId: ME,
    prize: "Lot",
    coins: 0,
    winners: 1,
    durationMs: 3_600_000,
    requiredRoleId: null,
  });
  const cancel = commandInteraction({ strings: { giveaway: giveaway.id }, guild: room.guild });

  (cancel.fake as unknown as { client: unknown }).client = { channels: { fetch: async () => room.channel } };
  await giveawayCancelCommand.execute(cancel.fake, context, { role: "admin" });
  expect(textOf(cancel.replies[0])).toContain(text.giveaway.cancelDone);
  expect((await engagementService.giveaway(giveaway.id))?.status).toBe("cancelled");
});

test("le lanceur de giveaways règle les échus, une seule fois", async () => {
  const { context, engagementService } = createContext();
  const room = server();
  const giveaway = await engagementService.startGiveaway({
    guildId: GUILD,
    channelId: CHANNEL,
    hostId: ME,
    prize: "Lot",
    coins: 0,
    winners: 1,
    durationMs: 60_000,
    requiredRoleId: null,
  });

  await engagementService.toggleEntry(giveaway.id, GUILD, OTHER, true);

  const run = createGiveawayRunner({ channels: { fetch: async () => room.channel } } as never, {
    dueGiveaways: async () => [giveaway],
    settle: (id) => engagementService.settle(id),
  });

  expect(await run()).toBe(1);
  expect(await run()).toBe(0);
  expect(context).toBeDefined();
});

test("/starboard set puis off : réglé, puis éteint ; un emoji illisible est refusé", async () => {
  const { context, engagementService } = createContext();
  const room = server();
  const set = commandInteraction({ strings: { emoji: "🔥" }, integers: { threshold: 4 }, guild: room.guild });

  (set.fake.options as unknown as { getChannel: () => unknown }).getChannel = () => ({ id: CHANNEL });
  await starboardSetCommand.execute(set.fake, context, { role: "admin" });
  expect(await engagementService.settings(GUILD)).toMatchObject({
    starboardChannelId: CHANNEL,
    starboardThreshold: 4,
    starboardEmoji: "🔥",
  });

  const bad = commandInteraction({ strings: { emoji: "abc" }, guild: room.guild });

  (bad.fake.options as unknown as { getChannel: () => unknown }).getChannel = () => ({ id: CHANNEL });
  await starboardSetCommand.execute(bad.fake, context, { role: "admin" });
  expect(textOf(bad.replies[0])).toContain(text.starboard.invalidEmoji);

  const off = commandInteraction({ guild: room.guild });

  await starboardOffCommand.execute(off.fake, context, { role: "admin" });
  expect((await engagementService.settings(GUILD)).starboardChannelId).toBeNull();
  await starboardOffCommand.execute(off.fake, context, { role: "admin" });
  expect(textOf(off.replies[1])).toContain(text.starboard.offAlready);
});
