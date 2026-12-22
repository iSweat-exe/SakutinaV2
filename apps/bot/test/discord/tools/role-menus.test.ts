import { expect, test } from "bun:test";
import { Collection, PermissionFlagsBits, PermissionsBitField, type Client } from "discord.js";

import { parseId } from "@/discord/components/custom-id.ts";
import { rolePanelComponents } from "@/discord/components/role-panels.ts";
import { messages } from "@/discord/messages.ts";
import { renderRolePanel, syncRolePanels } from "@/discord/tools/role-panels.ts";
import { handleRoleReaction } from "@/discord/tools/role-reactions.ts";
import type { RolePanel } from "@/domain/tools/tools-types.ts";
import { GUILD, ME, buttonInteraction, createContext, selectInteraction, type Sent } from "../../support/fakes.ts";
import { textOf } from "../../support/panel-text.ts";

const item = (roleId: string, patch: Partial<RolePanel["items"][number]> = {}) => ({
  roleId,
  label: roleId,
  durationSeconds: null,
  emoji: "",
  ...patch,
});

const menu = (patch: Partial<RolePanel> = {}): RolePanel => ({
  id: "m1",
  guildId: GUILD,
  title: "Jeux",
  description: "",
  channelId: "c1",
  messageId: "msg",
  mode: "toggle",
  kind: "button",
  maxRoles: 0,
  status: "posted",
  postedChannelId: "c1",
  repost: false,
  revision: 0,
  items: [item("a", { emoji: "🎮" }), item("b", { emoji: "🎨" })],
  ...patch,
});

/** A server whose member holds what the fake role port says they hold. */
function server(held: Set<string>) {
  const role = (id: string) => ({
    id,
    managed: false,
    permissions: new PermissionsBitField(0n),
    guild: {
      id: GUILD,
      members: {
        me: { permissions: new PermissionsBitField(PermissionFlagsBits.ManageRoles), roles: { highest: { comparePositionTo: () => 1 } } },
      },
    },
  });
  const member = () => ({
    id: ME,
    user: { bot: false },
    roles: { cache: new Map([...held].map((key) => [key.split(":")[1]!, {}])) },
  });

  return { id: GUILD, roles: { cache: new Collection(["a", "b"].map((id) => [id, role(id)])) }, members: { fetch: async () => member() } };
}

test("un bouton prend puis rend le rôle ; deux clics rapides respectent « un seul à la fois »", async () => {
  const { context, toolsStore, roles } = createContext();
  toolsStore.rolePanels.set("m1", menu({ mode: "single" }));
  const guild = server(roles.held);
  const press = async (roleId: string) => {
    const click = buttonInteraction({});
    Object.assign(click.fake, {
      guild,
      deferReply: async () => Object.assign(click.fake, { deferred: true }),
      editReply: async (payload: Sent) => void click.calls.edits.push(payload),
    });
    await rolePanelComponents.handle(click.fake, context, parseId(`rp:toggle:0:m1:${roleId}`)!, { role: "member" });

    return textOf(click.calls.edits[0]!);
  };

  await Promise.all([press("a"), press("b")]);

  expect([...roles.held]).toEqual([`${ME}:b`]);
  expect(await press("b")).toContain(messages.rolePanel.lost("<@&b>"));
  expect(roles.held.size).toBe(0);
  // Both adds are counted, the removal is not; no member is recorded.
  expect([...toolsStore.rolePicks.values()]).toEqual([2]);
});

test("le menu déroulant respecte la limite, donne pour un temps et répond en privé", async () => {
  const { context, toolsStore, roles } = createContext();
  const panel = menu({ kind: "select", maxRoles: 1, items: [item("a", { durationSeconds: 3600 }), item("b")] });
  toolsStore.rolePanels.set("m1", panel);
  const click = selectInteraction({ values: ["a", "b"] });
  const followUps: Sent[] = [];
  Object.assign(click.fake, {
    guild: server(roles.held),
    deferUpdate: async () => undefined,
    editReply: async () => undefined,
    followUp: async (payload: Sent) => void followUps.push(payload),
  });

  await rolePanelComponents.handle(click.fake, context, parseId("rp:pick:0:m1")!, { role: "member" });

  expect([...roles.held]).toEqual([`${ME}:a`]);
  expect((await context.roleGrantService.ofMember(GUILD, ME)).map((grant) => grant.source)).toEqual(["menu"]);
  expect(textOf(followUps[0]!)).toContain(messages.rolePanel.refused.limit("<@&b>"));
  expect(JSON.stringify(renderRolePanel(panel).components)).toContain('"max_values":1');
});

test("réactions : prendre et rendre, les réactions sans effet sont retirées", async () => {
  const { context, toolsStore, roles } = createContext();
  toolsStore.rolePanels.set("m1", menu({ kind: "reaction" }));
  const guild = server(roles.held);
  const takenBack: string[] = [];
  const reaction = (name: string, messageId = "msg") =>
    ({
      message: { id: messageId, guildId: GUILD, partial: true },
      emoji: { id: null, name },
      users: { remove: async () => void takenBack.push(name) },
      client: { user: { id: "bot" }, guilds: { cache: new Map([[GUILD, guild]]) } },
    }) as never;
  const by = { id: ME, bot: false } as never;

  await handleRoleReaction(context, reaction("🎮"), by, "react");
  expect([...roles.held]).toEqual([`${ME}:a`]);
  await handleRoleReaction(context, reaction("🎮"), by, "unreact");
  expect(roles.held.size).toBe(0);

  await handleRoleReaction(context, reaction("💣"), by, "react");
  await handleRoleReaction(context, reaction("🎮", "another message"), by, "react");
  await handleRoleReaction(context, reaction("🎮"), { id: "bot", bot: true } as never, "react");
  expect(takenBack).toEqual(["💣"]);
  expect(roles.held.size).toBe(0);
});

test("publication : réactions posées, ancien message supprimé quand le salon change", async () => {
  const { toolsStore } = createContext();
  toolsStore.rolePanels.set("m1", menu({ kind: "reaction", channelId: "c2", status: "pending" }));
  const log: string[] = [];
  const channel = (id: string) => ({
    isSendable: () => true,
    send: async () => (log.push(`send ${id}`), { id: "fresh" }),
    messages: {
      delete: async (message: string) => void log.push(`delete ${id}/${message}`),
      edit: async () => void log.push(`edit ${id}`),
      fetch: async () => ({ reactions: { cache: new Map() }, react: async (emoji: string) => void log.push(`react ${emoji}`) }),
    },
  });
  const client = {
    channels: {
      cache: new Map([
        ["c1", channel("c1")],
        ["c2", channel("c2")],
      ]),
    },
  } as unknown as Client;
  const invalidated: string[] = [];

  await syncRolePanels(client, toolsStore, (guildId) => void invalidated.push(guildId));

  expect(log).toEqual(["delete c1/msg", "send c2", "react 🎮", "react 🎨"]);
  expect(await toolsStore.rolePanel("m1")).toMatchObject({ status: "posted", messageId: "fresh", postedChannelId: "c2" });
  expect(invalidated).toEqual([GUILD]);
});
