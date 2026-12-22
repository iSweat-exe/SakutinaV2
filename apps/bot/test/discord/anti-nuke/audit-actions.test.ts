import { expect, test } from "bun:test";
import { AuditLogEvent, PermissionFlagsBits, type Guild, type GuildAuditLogsEntry } from "discord.js";

import { actionsOf } from "@/discord/anti-nuke/audit-actions.ts";
import { fakeGuild } from "./support.ts";

const world = fakeGuild();
const admin = world.addRole("Admin", { position: 5, permissions: PermissionFlagsBits.Administrator });
const plain = world.addRole("Plain", { position: 2 });
world.addMember("700001", { bot: true, roles: [admin] });
world.addMember("700002", { bot: true, roles: [plain] });

const read = (action: AuditLogEvent, targetId: string, changes: unknown[] = [], extra: unknown = null) =>
  actionsOf(
    world.guild as unknown as Guild,
    { id: "e", action, targetId, changes, extra, createdTimestamp: 0 } as unknown as GuildAuditLogsEntry,
  );

test("un rôle dangereux donné à un membre compte, un rôle ordinaire non", async () => {
  const actions = await read(AuditLogEvent.MemberRoleUpdate, "800001", [{ key: "$add", new: [{ id: admin.id }, { id: plain.id }] }]);

  expect(actions).toMatchObject([{ kind: "role_grant", targetId: admin.id, memberId: "800001", trigger: "roles_granted" }]);
});

test("des permissions dangereuses ajoutées à un rôle comptent ; en retirer, non", async () => {
  const dangerous = PermissionFlagsBits.BanMembers.toString();

  expect(await read(AuditLogEvent.RoleUpdate, plain.id, [{ key: "permissions", old: "0", new: dangerous }])).toMatchObject([
    { kind: "role_permissions", trigger: "roles_granted" },
  ]);
  expect(await read(AuditLogEvent.RoleUpdate, plain.id, [{ key: "permissions", old: dangerous, new: "0" }])).toEqual([]);
  expect(await read(AuditLogEvent.RoleUpdate, plain.id, [{ key: "name", old: "a", new: "b" }])).toEqual([]);
});

test("un bot ajouté ne compte que s'il a des droits dangereux", async () => {
  expect(await read(AuditLogEvent.BotAdd, "700001")).toMatchObject([{ kind: "bot_add", trigger: "bots" }]);
  expect(await read(AuditLogEvent.BotAdd, "700002")).toMatchObject([{ kind: "bot_add", trigger: null }]);
});

test("un élagage pèse le nombre de membres retirés", async () => {
  expect(await read(AuditLogEvent.MemberPrune, "", [], { removed: 12 })).toMatchObject([{ trigger: "members", weight: 12 }]);
});

test("les autres entrées du journal sont ignorées", async () => {
  expect(await read(AuditLogEvent.MessageDelete, "800001")).toEqual([]);
});
