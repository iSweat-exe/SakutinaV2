import { expect, test } from "bun:test";
import { Collection, PermissionFlagsBits, PermissionsBitField, type Client, type GuildMember, type Role } from "discord.js";

import { roleAllCommand } from "@/discord/commands/role/all.ts";
import { roleCancelCommand } from "@/discord/commands/role/cancel.ts";
import { roleGiveCommand } from "@/discord/commands/role/give.ts";
import { roleListCommand } from "@/discord/commands/role/list.ts";
import { parseId } from "@/discord/components/custom-id.ts";
import { roleComponents } from "@/discord/components/roles.ts";
import { rolesOf } from "@/discord/guilds/guild-sync.ts";
import { messages } from "@/discord/messages.ts";
import { createMassRoleRunner } from "@/discord/roles/mass-role-runner.ts";
import { createMemberRolePort } from "@/discord/roles/role-gateway.ts";
import { roleRefusal } from "@/discord/roles/role-safety.ts";
import { welcomeMember } from "@/discord/tools/onboarding.ts";
import { defaultOnboardingSettings } from "@/domain/tools/tools-types.ts";
import { GUILD, ME, buttonInteraction, commandInteraction, createContext, user, type Sent } from "../../support/fakes.ts";
import { buttonsOf, textOf } from "../../support/panel-text.ts";

/** A server where the bot's highest role sits at 50 and the administrator's at 40. */
function server() {
  const roles = new Collection<string, Role>();
  const rank = (position: number) => ({ highest: { comparePositionTo: (role: { position: number }) => position - role.position } });
  const me = {
    permissions: new PermissionsBitField(PermissionFlagsBits.ManageRoles),
    roles: { highest: { position: 50, comparePositionTo: rank(50).highest.comparePositionTo } },
  };
  const members = new Collection<string, GuildMember>();
  const guild = {
    id: GUILD,
    ownerId: "owner",
    available: true,
    roles: { cache: roles },
    members: {
      me,
      cache: members,
      fetch: async (query: string | { user: string }) => {
        const id = typeof query === "string" ? query : query.user;

        return members.get(id) ?? Promise.reject(new Error("unknown member"));
      },
    },
  };
  const role = (id: string, position: number, permissions = 0n, managed = false) => {
    const value = { id, name: id, color: 0, position, managed, guild, permissions: new PermissionsBitField(permissions) };
    roles.set(id, value as unknown as Role);

    return value as unknown as Role;
  };
  const member = (id: string, position: number) => {
    const value = { id, user: { bot: false }, guild, roles: { ...rank(position), cache: new Collection() } };
    members.set(id, value as unknown as GuildMember);

    return value as unknown as GuildMember;
  };

  role(GUILD, 0);
  member(ME, 40);

  return { guild, role, member };
}

test("aucun rôle sensible, géré, hors de portée ou @everyone n'est distribué", () => {
  const { guild, role, member } = server();
  const caller = member("caller", 40);

  expect(roleRefusal(role("ok", 10), caller)).toBeNull();
  expect(roleRefusal(guild.roles.cache.get(GUILD)!, caller)).toBe("everyone");
  expect(roleRefusal(role("bot", 10, 0n, true), caller)).toBe("managed");

  // One sensitive permission is enough.
  for (const flag of [PermissionFlagsBits.ManageRoles, PermissionFlagsBits.BanMembers, PermissionFlagsBits.MentionEveryone]) {
    expect(roleRefusal(role(`r${flag}`, 10, flag), caller)).toBe("sensitive");
  }

  expect(roleRefusal(role("above", 60), caller)).toBe("bot_rank");
  expect(roleRefusal(role("peer", 40), caller)).toBe("caller_rank");
  expect(roleRefusal(role("peer2", 45), member("owner", 1))).toBeNull();
});

test("le panneau ne propose pas un rôle qui n'a qu'une des permissions sensibles", () => {
  const { guild, role } = server();
  role("moderation", 10, PermissionFlagsBits.BanMembers);
  role("couleur", 10, PermissionFlagsBits.SendMessages);

  const assignable = Object.fromEntries(rolesOf(guild as never).map((entry) => [entry.roleId, entry.assignable]));

  expect(assignable).toEqual({ moderation: false, couleur: true });
});

test("accueil : un rôle au-dessus du bot ne prive pas des autres", async () => {
  const { context, toolsStore } = createContext();
  const { guild, role } = server();
  role("bas", 10);
  role("haut", 60);
  toolsStore.onboarding.set(GUILD, { ...defaultOnboardingSettings(GUILD), autoRoleIds: ["haut", "bas"] });
  const given: unknown[] = [];

  await welcomeMember(context, {
    id: "u1",
    displayName: "Mika",
    guild: { ...guild, channels: { cache: new Map() } },
    roles: { add: async (ids: unknown) => void given.push(ids) },
  } as unknown as GuildMember);

  expect(given).toEqual([["bas"]]);
});

test("tant que le bot n'est pas prêt, ou le serveur invisible, un retrait échoue au lieu d'être abandonné", async () => {
  const client = (ready: boolean) => ({ isReady: () => ready, guilds: { cache: new Map() } }) as unknown as Client;

  expect(await createMemberRolePort(client(false)).remove(GUILD, ME, "r", "x")).toBe("failed");
  expect(await createMemberRolePort(client(true)).remove(GUILD, ME, "r", "x")).toBe("failed");
});

test("/role all : confirmation, attribution en arrière-plan, progression mise à jour", async () => {
  const { context, directory, roles: discordRoles } = createContext();
  const { guild, role, member } = server();
  role("vip", 10);
  member("500", 1);
  directory.members = [
    { id: "500", bot: false, roleIds: [] },
    { id: "600", bot: false, roleIds: [] },
  ];

  const command = commandInteraction({ roles: { role: { id: "vip" } }, guild });
  await roleAllCommand.execute(command.fake, context, { role: "admin" });

  const confirm = buttonsOf(command.replies[0]!).find((button) => button.custom_id?.startsWith("rl:run:"))!;
  expect(textOf(command.replies[0]!)).toContain(messages.roles.confirmTitle);
  expect(await context.roleJobService.running(GUILD)).toBeNull();

  const posted: Sent[] = [];
  const edited: unknown[] = [];
  const channel = {
    isSendable: () => true,
    send: async (payload: Sent) => (posted.push(payload), { id: "progress" }),
    messages: { edit: async (_id: string, payload: unknown) => void edited.push(payload) },
  };

  // Someone who is not an administrator cannot confirm, even their own question.
  const denied = buttonInteraction({});
  await roleComponents.handle(Object.assign(denied.fake, { guild }), context, parseId(confirm.custom_id!)!, { role: "moderator" });
  expect(await context.roleJobService.running(GUILD)).toBeNull();

  const click = buttonInteraction({});
  Object.assign(click.fake, {
    guild,
    channel,
    channelId: "c",
    deferUpdate: async () => undefined,
    editReply: async (payload: Sent) => void click.calls.edits.push(payload),
  });
  await roleComponents.handle(click.fake, context, parseId(confirm.custom_id!)!, { role: "admin" });

  expect(await context.roleJobService.running(GUILD)).toMatchObject({ roleId: "vip", messageId: "progress", total: 2 });
  expect(textOf(posted[0]!)).toContain(messages.roles.status("running"));

  const client = { isReady: () => true, channels: { cache: new Map([["c", channel]]) } } as unknown as Client;
  await createMassRoleRunner(client, context.roleJobService)();

  expect(discordRoles.added.sort()).toEqual(["500:vip", "600:vip"]);
  expect(await context.roleJobService.running(GUILD)).toBeNull();
  expect(textOf(edited.at(-1) as Sent)).toContain(messages.roles.status("done"));
});

test("/role give pour un temps, /role list le montre, /role cancel sans attribution en cours", async () => {
  const { context, roles: discordRoles } = createContext();
  const { guild, role } = server();
  role("vip", 10);
  const target = user("500", "Aiko");

  const give = commandInteraction({ roles: { role: { id: "vip" } }, users: { member: target }, strings: { duration: "2h" }, guild });
  await roleGiveCommand.execute(give.fake, context, { role: "admin" });
  expect(discordRoles.added).toEqual(["500:vip"]);
  expect((await context.roleGrantService.ofMember(GUILD, "500")).map((grant) => grant.source)).toEqual(["command"]);

  const list = commandInteraction({ guild });
  await roleListCommand.execute(list.fake, context, { role: "admin" });
  expect(textOf(list.replies[0]!)).toContain("<@&vip> · <@500>");

  const cancel = commandInteraction({ guild });
  await roleCancelCommand.execute(cancel.fake, context, { role: "admin" });
  expect(textOf(cancel.replies[0]!)).toContain(messages.roles.nothingToCancel);
});

test("un rôle devenu sensible n'est donné par aucune voie, mais reste retirable", async () => {
  const { guild, role } = server();
  const calls: string[] = [];
  role("piege", 10, PermissionFlagsBits.Administrator);
  const client = {
    isReady: () => true,
    guilds: {
      cache: new Map([
        [
          GUILD,
          Object.assign(guild, {
            members: Object.assign(guild.members, {
              fetch: async () => ({ roles: { add: async () => void calls.push("add"), remove: async () => void calls.push("remove") } }),
            }),
          }),
        ],
      ]),
    },
  } as unknown as Client;
  const port = createMemberRolePort(client);

  expect(await port.add(GUILD, ME, "piege", "x")).toBe("failed");
  expect(await port.remove(GUILD, ME, "piege", "x")).toBe("ok");
  expect(calls).toEqual(["remove"]);
});
