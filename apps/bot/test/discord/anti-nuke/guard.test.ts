import { MemorySanctionStore } from "@/database/in-memory/memory-sanction-store.ts";
import { createAntiNukeGuard } from "@/discord/anti-nuke/guard.ts";
import { createScheduledSanctionRunner } from "@/discord/moderation/scheduled-sanctions.ts";
import { SanctionService } from "@/domain/moderation/sanction-service.ts";
import { VerificationService } from "@/domain/verification/verification-service.ts";
import type { Client } from "discord.js";
import { expect, test } from "bun:test";
import { AuditLogEvent, ChannelType, OverwriteType, PermissionFlagsBits } from "discord.js";

import { BOT_ID, GUILD_ID, OWNER_ID, ROGUE_ID, scene, type Scene } from "./support.ts";

/** Un serveur avec un rôle modérateur, deux membres qui le portent, une catégorie et quatre salons, déjà photographié. */
async function protectedServer(settings: Parameters<typeof scene>[0] = {}) {
  const world = await scene(settings);
  const admin = world.addRole("Admin", { position: 10, permissions: PermissionFlagsBits.Administrator });
  const helper = world.addRole("Helper", { position: 3 });
  world.addMember(ROGUE_ID, { roles: [admin] });
  world.addMember("500001", { roles: [helper] });
  world.addMember("500002", { roles: [helper] });
  const category = world.addChannel("Text", { type: ChannelType.GuildCategory, position: 0 });
  const channels = [1, 2, 3, 4].map((index) =>
    world.addChannel(`salon-${index}`, {
      parentId: category.id,
      position: index,
      overwrites: [{ id: helper.id, allow: 1n << 10n, deny: 0n }],
    }),
  );
  await world.tick();
  world.advance(120_000);

  return { ...world, admin, helper, category, channels };
}

async function deleteChannels(world: Scene, actorId: string, list: readonly { id: string; delete: () => Promise<void> }[]) {
  for (const channel of list) {
    await channel.delete();
    await world.audit(actorId, AuditLogEvent.ChannelDelete, channel.id);
  }
}

const restoreNow = async (world: Scene) => {
  world.advance(6_000);
  await world.tick();
};

const signalsOf = async (world: Scene, userId: string) =>
  (await world.verification.signalsFor(userId, "", 10)).map(({ signal }) => signal.kind);

const names = (world: Scene) => [...world.guild.channels.cache.values()].map((channel) => channel.name).sort();

test("au-delà de la limite, l'auteur perd ses rôles et les salons reviennent avec leurs permissions", async () => {
  const world = await protectedServer();
  await deleteChannels(world, ROGUE_ID, world.channels);

  const actor = world.guild.members.cache.get(ROGUE_ID)!;
  expect(actor.roles.cache.size).toBe(0);
  expect(world.posted.length).toBe(1);
  expect(world.dms.length).toBe(1);

  await restoreNow(world);

  expect(names(world)).toEqual(["Text", "salon-1", "salon-2", "salon-3", "salon-4"]);
  const rebuilt = [...world.guild.channels.cache.values()].find((channel) => channel.name === "salon-2")!;
  expect(rebuilt.parentId).toBe(world.category.id);
  expect(rebuilt.permissionOverwrites.cache.get(world.helper.id)?.allow.bitfield).toBe(1n << 10n);
  expect(world.store.restoreJobs()[0]).toMatchObject({ status: "done", restoredChannels: 4, failed: 0 });
  expect(world.store.remapped.map((entry) => entry.oldId).sort()).toEqual(world.channels.map((channel) => channel.id).sort());
  const incident = (await world.store.openIncident(GUILD_ID))!;
  expect(incident.actors).toMatchObject([{ actorId: ROGUE_ID, outcome: "roles_removed" }]);
  expect((await world.store.log(incident.id)).map((entry) => entry.code)).toEqual([
    "limit",
    "response",
    "alerted",
    "restore_started",
    "restored",
  ]);
  expect((await world.auditLog.listForGuild(GUILD_ID, 10)).map((event) => event.action)).toEqual(["antinuke.restored", "antinuke.stopped"]);
  expect(await signalsOf(world, ROGUE_ID)).toEqual(["nuke"]);
});

test("à la limite exacte, rien ne se passe", async () => {
  const world = await protectedServer();
  await deleteChannels(world, ROGUE_ID, world.channels.slice(0, 3));

  expect(world.guild.members.cache.get(ROGUE_ID)!.roles.cache.size).toBe(1);
  expect(await world.store.openIncident(GUILD_ID)).toBeNull();
});

test("des actions espacées de plus d'une minute ne s'additionnent pas", async () => {
  const world = await protectedServer();

  for (const channel of world.channels) {
    await deleteChannels(world, ROGUE_ID, [channel]);
    world.advance(61_000);
  }

  expect(await world.store.openIncident(GUILD_ID)).toBeNull();
});

test("le propriétaire, le bot et les comptes de confiance ne sont jamais arrêtés", async () => {
  const world = await protectedServer({ trustedIds: [ROGUE_ID] });
  await deleteChannels(world, ROGUE_ID, world.channels.slice(0, 2));
  await deleteChannels(world, OWNER_ID, world.channels.slice(2, 3));
  await deleteChannels(world, BOT_ID, world.channels.slice(3));

  for (let index = 0; index < 5; index += 1) {
    await world.audit(OWNER_ID, AuditLogEvent.ChannelDelete, `gone-${index}`);
    await world.audit(ROGUE_ID, AuditLogEvent.ChannelDelete, `other-${index}`);
  }

  expect(await world.store.openIncident(GUILD_ID)).toBeNull();
});

test("protection éteinte : rien n'est compté ni photographié", async () => {
  const world = await protectedServer({ enabled: false });
  await deleteChannels(world, ROGUE_ID, world.channels);

  expect(await world.store.openIncident(GUILD_ID)).toBeNull();
  expect(await world.store.latestSnapshot(GUILD_ID)).toBeNull();
});

test("un rôle supprimé est recréé, rendu à ses porteurs et remis dans les salons", async () => {
  const world = await protectedServer({ limits: { channels: 3, roles: 0, members: 5, webhooks: 3, bots: 1 } });
  await world.helper.delete();
  await world.audit(ROGUE_ID, AuditLogEvent.RoleDelete, world.helper.id);
  await restoreNow(world);

  const role = [...world.guild.roles.cache.values()].find((entry) => entry.name === "Helper")!;
  expect(role.id).not.toBe(world.helper.id);
  expect(role.position).toBe(3);

  for (const id of ["500001", "500002"]) {
    expect([...world.guild.members.cache.get(id)!.roles.cache.keys()]).toEqual([role.id]);
  }

  const channel = world.guild.channels.cache.get(world.channels[0]!.id)!;
  expect(channel.permissionOverwrites.cache.get(role.id)?.allow.bitfield).toBe(1n << 10n);
});

test("ce que l'auteur a créé est supprimé : salons en rafale et webhooks", async () => {
  const world = await protectedServer({ limits: { channels: 1, roles: 3, members: 5, webhooks: 1, bots: 1 } });
  const spam = [world.addChannel("raid-1"), world.addChannel("raid-2")];
  world.webhooks.add("hook-1");
  await world.audit(ROGUE_ID, AuditLogEvent.WebhookCreate, "hook-1");

  for (const channel of spam) {
    await world.audit(ROGUE_ID, AuditLogEvent.ChannelCreate, channel.id);
  }

  await restoreNow(world);

  expect(names(world)).toEqual(["Text", "salon-1", "salon-2", "salon-3", "salon-4"]);
  expect(world.webhooks.size).toBe(0);
});

test("les membres bannis par l'auteur sont débannis, sans sanction ni fait de risque contre eux", async () => {
  const world = await protectedServer({ limits: { channels: 3, roles: 3, members: 1, webhooks: 3, bots: 1 } });

  for (const id of ["500001", "500002"]) {
    await world.discord.members.ban(id);
    await world.sanctionService.recordBan(GUILD_ID, id, ROGUE_ID, "attaque");
    await world.verification.addSignal(GUILD_ID, id, "ban", world.clock());
    await world.audit(ROGUE_ID, AuditLogEvent.MemberBanAdd, id);
  }

  expect(await world.guard.isVictim(GUILD_ID, "500001")).toBe(true);
  expect(await signalsOf(world, "500001")).toEqual([]);

  await restoreNow(world);

  expect(world.banned.size).toBe(0);
  expect(await world.sanctionService.find(1)).toBeNull();
  expect(await world.sanctionService.find(2)).toBeNull();
});

test("les retraits demandés au bot comptent contre le modérateur qui les demande", async () => {
  const world = await protectedServer({ limits: { channels: 3, roles: 3, members: 1, webhooks: 3, bots: 1 } });

  await world.guard.onDelegatedRemoval(world.discord, ROGUE_ID, "500001", "member_kick");
  await world.guard.onDelegatedRemoval(world.discord, ROGUE_ID, "500002", "member_kick");

  expect((await world.store.openIncident(GUILD_ID))?.trigger).toBe("members");
  expect(world.guild.members.cache.get(ROGUE_ID)!.roles.cache.size).toBe(0);
});

test("un auteur placé au-dessus du bot n'est pas arrêté, et c'est écrit", async () => {
  const world = await protectedServer();
  world.admin.position = 60;
  await deleteChannels(world, ROGUE_ID, world.channels);

  const incident = (await world.store.openIncident(GUILD_ID))!;
  expect(incident.actors[0]?.outcome).toBe("failed");
  expect(world.guild.members.cache.get(ROGUE_ID)!.roles.cache.size).toBe(1);
});

test("réponse « bannir »", async () => {
  const world = await protectedServer({ response: "ban" });
  await deleteChannels(world, ROGUE_ID, world.channels);

  expect(world.banned.has(ROGUE_ID)).toBe(true);
});

test("le rôle propre d'un bot attaquant ne se retire pas : ses permissions sont vidées", async () => {
  const world = await protectedServer();
  const rogue = "600000";
  const own = world.addRole("Rogue bot", { position: 8, permissions: PermissionFlagsBits.Administrator, managed: true, botId: rogue });
  world.addMember(rogue, { bot: true, roles: [own] });
  await deleteChannels(world, rogue, world.channels);

  expect(own.permissions.bitfield).toBe(0n);
  expect((await world.store.openIncident(GUILD_ID))?.actors[0]).toMatchObject({ outcome: "neutralised", bot: true });
});

test("restauration automatique coupée : le serveur reste en l'état, le propriétaire la lance", async () => {
  const world = await protectedServer({ autoRestore: false });
  await deleteChannels(world, ROGUE_ID, world.channels);
  await restoreNow(world);
  expect(names(world)).toEqual(["Text"]);

  await world.store.addCommand({ id: "cmd-1", guildId: GUILD_ID, action: "restore", requestedBy: OWNER_ID });
  await restoreNow(world);

  expect(names(world)).toEqual(["Text", "salon-1", "salon-2", "salon-3", "salon-4"]);
  expect(world.store.commands[0]?.status).toBe("done");
});

test("seule une demande du propriétaire est exécutée", async () => {
  const world = await protectedServer();
  await world.store.addCommand({ id: "cmd-1", guildId: GUILD_ID, action: "restore", requestedBy: ROGUE_ID });
  await world.tick();

  expect(world.store.commands[0]).toMatchObject({ status: "failed", error: "not_owner" });
  expect(world.store.restoreJobs()).toEqual([]);
});

test("aucune photo après l'attaque : la bonne reste, et une demande de photo pendant l'attaque est refusée", async () => {
  const world = await protectedServer({ autoRestore: false });
  const before = (await world.store.latestSnapshot(GUILD_ID))!;
  await deleteChannels(world, ROGUE_ID, world.channels);
  await world.store.addCommand({ id: "cmd-1", guildId: GUILD_ID, action: "snapshot", requestedBy: OWNER_ID });
  world.advance(3_600_000);
  await world.tick();

  expect(world.store.commands[0]).toMatchObject({ status: "failed", error: "attack" });
  expect((await world.store.latestSnapshot(GUILD_ID))?.id).toBe(before.id);
});

test("une restauration reprise après un redémarrage ne recrée rien en double", async () => {
  const world = await protectedServer();
  await deleteChannels(world, ROGUE_ID, world.channels);
  await restoreNow(world);
  const job = world.store.restoreJobs()[0]!;
  await world.store.updateRestore(job.id, { status: "running" });
  await restoreNow(world);

  expect(names(world)).toEqual(["Text", "salon-1", "salon-2", "salon-3", "salon-4"]);
});

test("un incident calme se ferme", async () => {
  const world = await protectedServer();
  await deleteChannels(world, ROGUE_ID, world.channels);
  await restoreNow(world);
  world.advance(3 * 60_000);
  await world.tick();

  expect(await world.store.openIncident(GUILD_ID)).toBeNull();
});

test("un dégât fait pendant la restauration est réparé par un second passage, photos gelées entre-temps", async () => {
  const world = await protectedServer();
  await deleteChannels(world, ROGUE_ID, world.channels);
  const create = world.guild.channels.create;
  let late = true;
  world.guild.channels.create = (async (options: Parameters<typeof create>[0]) => {
    if (late) {
      late = false;
      await world.category.delete();
      await world.audit(ROGUE_ID, AuditLogEvent.ChannelDelete, world.category.id);
    }

    return create(options);
  }) as typeof create;
  await restoreNow(world);

  expect(await world.store.unresolvedIncident(GUILD_ID)).not.toBeNull();
  await restoreNow(world);

  expect(names(world)).toEqual(["Text", "salon-1", "salon-2", "salon-3", "salon-4"]);
  expect(await world.store.unresolvedIncident(GUILD_ID)).toBeNull();
});

test("un auteur qu'on n'a pas pu arrêter et qui recommence après la restauration est de nouveau réparé", async () => {
  const world = await protectedServer();
  world.admin.position = 60;
  await deleteChannels(world, ROGUE_ID, world.channels);
  await restoreNow(world);
  const rebuilt = [...world.guild.channels.cache.values()].filter((channel) => channel.name !== "Text");
  await deleteChannels(world, ROGUE_ID, rebuilt.slice(0, 1));
  await restoreNow(world);

  expect(names(world)).toEqual(["Text", "salon-1", "salon-2", "salon-3", "salon-4"]);
});

test("un salon reconstruit ne redonne pas à l'auteur ses permissions propres", async () => {
  const world = await protectedServer();
  const channel = world.addChannel("staff", {
    overwrites: [
      { id: ROGUE_ID, type: OverwriteType.Member, allow: 1n << 4n, deny: 0n },
      { id: "500001", type: OverwriteType.Member, allow: 1n << 10n, deny: 0n },
    ],
  });
  world.advance(31 * 60_000);
  await world.tick();
  world.advance(120_000);
  await deleteChannels(world, ROGUE_ID, [channel, ...world.channels.slice(0, 3)]);
  await restoreNow(world);

  const rebuilt = [...world.guild.channels.cache.values()].find((entry) => entry.name === "staff")!;
  expect([...rebuilt.permissionOverwrites.cache.keys()]).toEqual(["500001"]);
});

test("un bannissement bien postérieur à l'attaque n'est plus celui d'une victime", async () => {
  const world = await protectedServer({ limits: { channels: 3, roles: 3, members: 1, webhooks: 3, bots: 1 } });
  await world.audit(ROGUE_ID, AuditLogEvent.MemberBanAdd, "500001");
  await world.audit(ROGUE_ID, AuditLogEvent.MemberBanAdd, "500002");
  world.advance(60 * 60_000);

  expect(await world.guard.isVictim(GUILD_ID, "500001")).toBe(false);
});

test("sans la liste complète des membres, aucune photo n'est gardée", async () => {
  const world = await scene();
  Object.defineProperty(world.guild, "memberCount", { get: () => 1_000 });
  world.guild.members.fetch = async () => {
    throw new Error("rate limited");
  };
  await world.tick();

  expect(await world.store.latestSnapshot(GUILD_ID)).toBeNull();
});

test("des bannissements programmés ne contournent pas la limite : leur auteur est arrêté et le reste est annulé", async () => {
  const world = await protectedServer({ limits: { channels: 3, roles: 3, members: 2, webhooks: 3, bots: 1 } });
  const sanctions = new MemorySanctionStore();
  const sanctionService = new SanctionService(sanctions, world.clock);
  const guild = Object.assign(world.discord as unknown as Record<string, unknown>, { available: true });
  const guard = createAntiNukeGuard({
    client: { ...world.client, guilds: { cache: new Map([[GUILD_ID, guild]]) } } as unknown as Client,
    service: world.service,
    sanctionService,
    verificationService: new VerificationService(world.verification, "salt", world.clock),
    auditLog: world.auditLog,
    post: async () => true,
    clock: world.clock,
  });
  const run = createScheduledSanctionRunner({
    client: { user: { id: BOT_ID }, guilds: { cache: new Map([[GUILD_ID, guild]]) }, users: { fetch: async () => null } } as never,
    sanctionService,
    guildService: { settings: async () => ({ adminRoleIds: [], moderatorRoleIds: [] }) } as never,
    auditLog: world.auditLog,
    onRemoval: (target, requester, id) => guard.onDelegatedRemoval(target, requester, id, "member_ban"),
    clock: world.clock,
  });

  Object.assign(world.guild.members.cache.get(ROGUE_ID)!, { guild });
  // A panel administrator added by hand keeps the right to ask once their roles are gone: only the cancellation stops them.
  sanctions.panelAdmins.add(`${GUILD_ID}:${ROGUE_ID}`);

  for (let i = 1; i <= 8; i += 1) {
    await sanctionService.schedule({
      guildId: GUILD_ID,
      memberId: `70000${i}`,
      kind: "ban",
      reason: "queue",
      requestedBy: ROGUE_ID,
      source: "panel",
      deleteDays: 0,
      requestedAt: world.clock(),
      startsAt: world.clock(),
      endsAt: null,
    });
  }

  await run();
  await run();

  expect(sanctions.scheduled.map((item) => item.status)).toEqual(["done", "done", "done", ...Array(5).fill("cancelled")]);
});
