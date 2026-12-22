import { expect, test } from "bun:test";

import type { GuildMember, Message } from "discord.js";

import { pollCreateCommand } from "@/discord/commands/poll/create.ts";
import { configStartCommand } from "@/discord/commands/config/start.ts";
import { answerCustomMessage } from "@/discord/tools/custom-messages.ts";
import { farewellMember, welcomeMember } from "@/discord/tools/onboarding.ts";
import { renderRolePanel } from "@/discord/tools/role-panels.ts";
import { defaultOnboardingSettings, type CustomMessage, type RolePanel } from "@/domain/tools/tools-types.ts";
import { GUILD, commandInteraction, createContext, isEphemeral, type Sent } from "../../support/fakes.ts";
import { textOf } from "../../support/panel-text.ts";

test("/poll create : sondage natif avec les réponses saisies, 24 h par défaut", async () => {
  const { context } = createContext();
  const call = commandInteraction({
    strings: { question: "Pizza ?", option1: "Oui", option2: " Non ", option3: "" },
    booleans: { multiple: true },
  });

  await pollCreateCommand.execute(call.fake, context, { role: "member" });

  expect(call.replies[0]).toMatchObject({
    poll: { question: { text: "Pizza ?" }, answers: [{ text: "Oui" }, { text: "Non" }], duration: 24, allowMultiselect: true },
  });
});

test("/poll create : deux réponses identiques sont refusées en privé", async () => {
  const { context } = createContext();
  const call = commandInteraction({ strings: { question: "Pizza ?", option1: "Oui", option2: "oui" } });

  await pollCreateCommand.execute(call.fake, context, { role: "member" });

  expect(isEphemeral(call.replies[0])).toBe(true);
  expect(call.replies[0]).not.toHaveProperty("poll");
});

test("/config start : un message privé avec le lien du panneau et celui du guide", async () => {
  const { context } = createContext();
  const call = commandInteraction({});

  await configStartCommand.execute(call.fake, context, { role: "admin" });

  const reply = call.replies[0] as { components: Array<{ toJSON(): unknown }> };
  const json = JSON.stringify(reply.components.map((component) => component.toJSON()));
  expect(isEphemeral(call.replies[0])).toBe(true);
  expect(textOf(call.replies[0]!)).toContain("Configurer Sakutina");
  expect(json).toContain(`https://panel.sakutina.isweat.xyz/servers/${GUILD}`);
  expect(json).toContain("https://panel.sakutina.isweat.xyz/docs/getting-started");
});

/** A plain role below the bot's, as `roleRefusal` reads it. */
function fakeRole(id: string, patch: { sensitive?: boolean; aboveBot?: boolean } = {}) {
  return {
    id,
    managed: false,
    permissions: { any: () => patch.sensitive === true },
    guild: {
      id: GUILD,
      members: {
        me: { permissions: { has: () => true }, roles: { highest: { comparePositionTo: () => (patch.aboveBot ? -1 : 1) } } },
      },
    },
  };
}

function fakeMember(patch: { channel?: unknown; roles?: string[]; sent?: Sent[]; given?: string[][] } = {}) {
  const posted: Sent[] = [];
  const channel = patch.channel ?? { isSendable: () => true, send: async (payload: Sent) => void posted.push(payload) };
  const member = {
    id: "u1",
    displayName: "Mika",
    user: { username: "mika" },
    displayAvatarURL: () => "https://cdn.test/a.png",
    guild: {
      id: GUILD,
      name: "Uwu",
      memberCount: 12,
      roles: { cache: new Map((patch.roles ?? ["r2"]).map((id) => [id, fakeRole(id)])) },
      channels: { cache: new Map([["c1", channel]]) },
    },
    roles: { add: async (ids: string[]) => void patch.given?.push(ids) },
    send: async (payload: Sent) => void patch.sent?.push(payload),
  } as unknown as GuildMember;

  return { member, posted };
}

test("accueil : message dans le salon, message privé et rôles automatiques (seulement ceux qui existent)", async () => {
  const { context, toolsStore } = createContext();
  toolsStore.onboarding.set(GUILD, {
    ...defaultOnboardingSettings(GUILD),
    welcomeEnabled: true,
    welcomeChannelId: "c1",
    dmEnabled: true,
    autoRoleIds: ["r2", "disparu"],
  });
  const sent: Sent[] = [];
  const given: string[][] = [];
  const { member, posted } = fakeMember({ sent, given });

  await welcomeMember(context, member);

  expect(textOf(posted[0]!)).toContain("Bienvenue <@u1> sur Uwu ! Vous êtes le membre n°12.");
  expect(textOf(sent[0]!)).toContain("Bienvenue sur Uwu !");
  expect(given).toEqual([["r2"]]);
});

test("accueil et départ : rien n'est envoyé tant que le serveur ne les a pas ouverts", async () => {
  const { context } = createContext();
  const { member, posted } = fakeMember();

  await welcomeMember(context, member);
  await farewellMember(context, member);

  expect(posted).toHaveLength(0);
});

test("départ : le message du serveur remplace le nom", async () => {
  const { context, toolsStore } = createContext();
  toolsStore.onboarding.set(GUILD, { ...defaultOnboardingSettings(GUILD), farewellEnabled: true, farewellChannelId: "c1" });
  const { member, posted } = fakeMember();

  await farewellMember(context, member);

  expect(textOf(posted[0]!)).toContain("Mika a quitté Uwu.");
});

test("message personnalisé : répond au déclencheur, une fois par délai", async () => {
  const { context, toolsStore } = createContext();
  const custom: CustomMessage = {
    id: "m1",
    guildId: GUILD,
    name: "regles",
    trigger: "!regles",
    matchKind: "exact",
    response: "Lisez #règles.",
    enabled: true,
    cooldownSeconds: 60,
  };
  toolsStore.messages.push(custom);
  const replies: Sent[] = [];
  const message = {
    guildId: GUILD,
    content: "!regles",
    reply: async (payload: Sent) => void replies.push(payload),
  } as unknown as Message<true>;

  await answerCustomMessage(context, message);
  await answerCustomMessage(context, message);
  await answerCustomMessage(context, { ...message, content: "bonjour" } as unknown as Message<true>);

  expect(replies).toHaveLength(1);
  expect(textOf(replies[0]!)).toContain("Lisez #règles.");
});

test("message personnalisé : les variables ${...} prennent les valeurs du membre qui déclenche", async () => {
  const { context, toolsStore, economyService } = createContext();
  await economyService.welcome(GUILD, "u9", 250);
  toolsStore.messages.push({
    id: "m2",
    guildId: GUILD,
    name: "solde",
    trigger: "!solde",
    matchKind: "exact",
    response: "${userName} a ${userBalance} (${inconnue})",
    enabled: true,
    cooldownSeconds: 0,
  });
  const replies: Sent[] = [];
  const message = {
    guildId: GUILD,
    content: "!solde",
    author: { id: "u9", displayName: "Mika" },
    member: { displayName: "Mika" },
    reply: async (payload: Sent) => void replies.push(payload),
  } as unknown as Message<true>;

  await answerCustomMessage(context, message);

  expect(textOf(replies[0]!)).toContain("Mika a 250 pièces (${inconnue})");
});

test("panneau de rôles : un bouton par rôle, cinq par rangée, identifiants portant le panneau et le rôle", () => {
  const items = Array.from({ length: 7 }, (_, index) => ({
    roleId: `r${index}`,
    label: `Rôle ${index}`,
    durationSeconds: null,
    emoji: "",
  }));
  const panel: RolePanel = {
    id: "p1",
    guildId: GUILD,
    title: "Rôles",
    description: "",
    channelId: "c1",
    messageId: null,
    mode: "toggle",
    kind: "button",
    maxRoles: 0,
    status: "pending",
    postedChannelId: null,
    repost: false,
    revision: 0,
    items,
  };
  const rendered = renderRolePanel(panel);
  const rows = rendered.components.filter(
    (component) =>
      "components" in component &&
      component.components.length > 0 &&
      "data" in component.components[0]! &&
      "custom_id" in (component.components[0] as { data: object }).data,
  );

  expect(rows).toHaveLength(2);
  expect(JSON.stringify(rendered.components)).toContain("rp:toggle:0:p1:r6");
});
