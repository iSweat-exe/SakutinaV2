import { Collection } from "discord.js";
import { expect, test } from "bun:test";

import { guildMemberAdd } from "@/discord/events/guild-member-add.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { ActivityTracker } from "@/domain/activity/activity-tracker.ts";
import type { AuditEvent } from "@/domain/audit/audit-event.ts";
import { DEFAULT_COMMUNITY_SETTINGS } from "@/domain/community/community-types.ts";

function setup(
  options: {
    removed?: boolean;
    startingBalance?: number;
    welcomeFails?: boolean;
    alert?: unknown;
    attribution?: unknown;
    auditFails?: boolean;
  } = {},
) {
  const calls: string[] = [];
  const audit: AuditEvent[] = [];
  const welcomes: unknown[][] = [];
  const alerts: unknown[][] = [];
  const joins: unknown[][] = [];
  const identity: string[] = [];
  const activityTracker = new ActivityTracker();
  const context = {
    activityTracker,
    communityService: { settings: async () => DEFAULT_COMMUNITY_SETTINGS },
    auditLog: {
      append: async (event: AuditEvent) => {
        if (options.auditFails) throw new Error("db down");
        audit.push(event);
      },
    },
    inviteTracker: { attributeJoin: async () => options.attribution ?? null },
    inviteService: { recordJoin: async (...args: unknown[]) => void joins.push(args) },
    guildSync: { schedule: () => undefined },
    memberService: {
      markJoined: async () => void calls.push("markJoined"),
      setIdentity: async () => void calls.push("setIdentity"),
    },
    phaethonService: { checkNewcomer: async () => options.alert ?? null },
    phaethonTracker: { recordIdentity: (event: { kind: string }) => void identity.push(event.kind) },
    alerts: async (...args: unknown[]) => void alerts.push(args),
    economyService: {
      welcome: async (...args: unknown[]) => {
        welcomes.push(args);
        if (options.welcomeFails) throw new Error("db down");
      },
    },
    guildService: { settings: async () => ({ startingBalance: options.startingBalance ?? 250 }) },
    raidGuard: { onJoin: async () => (calls.push("raidGuard"), options.removed ?? false) },
  } as unknown as HandlerContext;

  return { context, calls, audit, welcomes, alerts, activityTracker, joins, identity };
}

const member = (bot = false) =>
  ({
    id: "m1",
    displayName: "Ana",
    guild: { id: "g1", memberCount: 3 },
    user: {
      id: "m1",
      bot,
      username: "ana",
      avatar: null,
      createdAt: new Date("2026-01-01"),
      displayAvatarURL: () => "",
      avatarURL: () => null,
    },
    roles: { cache: new Collection() },
  }) as never;

test("un bot qui arrive n'est ni enregistré, ni doté, ni audité", async () => {
  const { context, calls, audit, welcomes } = setup();

  await guildMemberAdd.execute(context, member(true));

  expect(calls).toEqual([]);
  expect(welcomes).toEqual([]);
  expect(audit).toEqual([]);
});

test("l'anti-raid passe avant tout, puis la fiche, le solde de départ et le journal", async () => {
  const { context, calls, audit, welcomes, identity } = setup({ startingBalance: 300 });

  await guildMemberAdd.execute(context, member());

  expect(identity).toEqual(["join"]);
  expect(calls).toEqual(["raidGuard", "markJoined", "setIdentity"]);
  expect(welcomes).toEqual([["g1", "m1", 300]]);
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ action: "member.joined", guildId: "g1", actorId: null, targetId: "m1" });
});

test("un compte expulsé ou banni par l'anti-raid ne reçoit pas de solde de départ", async () => {
  const { context, welcomes, audit } = setup({ removed: true });

  await guildMemberAdd.execute(context, member());

  expect(welcomes).toEqual([]);
  expect(audit[0]?.action).toBe("member.joined");
});

test("un échec du solde de départ n'empêche ni le journal ni le reste", async () => {
  const { context, audit } = setup({ welcomeFails: true });

  await guildMemberAdd.execute(context, member());

  expect(audit.map((event) => event.action)).toEqual(["member.joined"]);
});

test("un journal d'audit en panne ne fait pas échouer l'arrivée", async () => {
  const { context, welcomes } = setup({ auditFails: true });

  await guildMemberAdd.execute(context, member());

  expect(welcomes).toHaveLength(1);
});

test("une alerte Phaéthon pour un compte récent est publiée sur le serveur", async () => {
  const alert = { kind: "newcomer" };
  const { context, alerts } = setup({ alert });

  await guildMemberAdd.execute(context, member());

  expect(alerts).toEqual([["g1", [alert]]]);
});

test("une invitation attribuée est inscrite dans le journal avec son code", async () => {
  const { context, audit } = setup({ attribution: { inviterId: "inviter", code: "abc" } });

  await guildMemberAdd.execute(context, member());

  expect(audit.map((event) => event.action)).toEqual(["member.joined", "invite.attributed"]);
  expect(audit[1]).toMatchObject({ actorId: "inviter", targetId: "m1", metadata: { inviteCode: "abc" } });
});

test("l'arrivée est notée dans le compteur d'invitations, avec l'inviteur quand il est connu", async () => {
  const known = setup({ attribution: { code: "abc", inviterId: "inviter" } });
  await guildMemberAdd.execute(known.context, member());
  expect(known.joins).toEqual([["g1", "m1", "inviter", "abc", expect.any(Date)]]);

  const unknown = setup();
  await guildMemberAdd.execute(unknown.context, member());
  expect(unknown.joins).toEqual([["g1", "m1", null, null, expect.any(Date)]]);

  const self = setup({ attribution: { code: "abc", inviterId: "m1" } });
  await guildMemberAdd.execute(self.context, member());
  expect(self.joins[0]?.[2]).toBeNull();
});
