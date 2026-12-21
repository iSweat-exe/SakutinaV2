import { expect, test } from "bun:test";

import { AUTO_DEFER_AFTER_MS, MEMBER_COMMANDS_IN_FLIGHT, interactionCreate } from "@/discord/events/interaction-create.ts";
import { messages } from "@/discord/messages.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { GUILD, ME, createContext, isEphemeral, type Sent } from "../../support/fakes.ts";
import { textOf } from "../../support/panel-text.ts";

/** Le contexte de test n'a pas la configuration des rôles Discord : on la lui ajoute. */
function routed(): HandlerContext {
  const { context } = createContext();

  return {
    ...context,
    config: { ...context.config, adminRoleIds: [], moderatorRoleIds: [] },
  } as HandlerContext;
}

function slash(section: string, subcommand: string | null, options: { admin?: boolean } = {}) {
  const replies: Sent[] = [];
  const interaction = {
    isChatInputCommand: () => true,
    commandName: section,
    guildId: GUILD,
    guild: { ownerId: "propriétaire" },
    user: { id: ME, displayName: "Moi", displayAvatarURL: () => "https://cdn.test/me.png" },
    memberPermissions: { has: () => options.admin === true },
    member: { roles: [] },
    deferred: false,
    replied: false,
    options: {
      getSubcommand: () => subcommand,
      getUser: () => null,
      getInteger: () => null,
      getString: (name: string) => (name === "category" ? "economy" : null),
      getBoolean: () => null,
    },
    reply: async (payload: Sent) => {
      replies.push(payload);
    },
  };

  return { interaction: interaction as never, replies };
}

test("une sous-commande de membre s'exécute dans sa section", async () => {
  const context = routed();
  const { interaction, replies } = slash("economy", "balance");

  await interactionCreate.execute(context, interaction);

  expect(textOf(replies[0])).toContain(messages.economy.balance.title);
});

test("le rôle est vérifié par sous-commande : un membre ne peut pas lancer /server health ni /phaethon profile", async () => {
  const context = routed();

  for (const [section, subcommand] of [
    ["server", "health"],
    ["server", "inactive"],
    ["phaethon", "profile"],
    ["phaethon", "search"],
    ["mod", "warn"],
    ["mod", "kick"],
    ["mod", "ban"],
    ["mod", "purge"],
  ] as const) {
    const { interaction, replies } = slash(section, subcommand);

    await interactionCreate.execute(context, interaction);

    expect(isEphemeral(replies[0])).toBe(true);
    expect(textOf(replies[0])).toContain(messages.errors.unauthorized);
  }
});

test("la même section reste ouverte aux membres pour ses sous-commandes publiques", async () => {
  const context = routed();
  const { interaction, replies } = slash("server", "leaderboard");

  await interactionCreate.execute(context, interaction);

  expect(replies).toHaveLength(1);
  expect(textOf(replies[0])).not.toContain(messages.errors.unauthorized);
});

test("une section ou une sous-commande inconnue, ou une section seule, ne répond rien", async () => {
  const context = routed();

  for (const [section, subcommand] of [
    ["inconnue", "balance"],
    ["economy", "inconnue"],
    ["economy", null],
  ] as const) {
    const { interaction, replies } = slash(section, subcommand);

    await interactionCreate.execute(context, interaction);

    expect(replies).toEqual([]);
  }
});

// ------------------------------------------------------------------ hors serveur (messages privés)

/** Une interaction sans serveur : le salon est la conversation privée. */
function direct(section: string, subcommand: string | null, channelId = "dm-1", as = "toi") {
  const replies: Sent[] = [];
  const edits: Sent[] = [];
  const interaction = {
    isChatInputCommand: () => true,
    commandName: section,
    guildId: null,
    channelId,
    user: { id: as, bot: false },
    deferred: false,
    replied: false,
    options: { getSubcommand: () => subcommand, getUser: () => null },
    reply: async (payload: Sent) => {
      replies.push(payload);
    },
    deferReply: async function (this: { deferred: boolean }) {
      this.deferred = true;
    },
    editReply: async (payload: Sent) => {
      edits.push(payload);
    },
  };

  return { interaction: interaction as never, replies, edits };
}

test("hors serveur, /interact répond (rôle membre, sans réglages de serveur) et compte par conversation", async () => {
  const context = routed();
  const target = { id: "ami", bot: false };
  const withTarget = (channelId: string) => {
    const call = direct("interact", "hug", channelId);

    (call.interaction as { options: { getUser: () => unknown } }).options.getUser = () => target;

    return call;
  };

  const first = withTarget("dm-1");
  await interactionCreate.execute(context, first.interaction);
  expect(first.replies).toHaveLength(0);
  expect(textOf(first.edits[0])).toContain("<@toi> fait un câlin à <@ami>.");
  expect(textOf(first.edits[0])).toContain(messages.social.interact.received("<@ami>", 1, true));

  await interactionCreate.execute(context, withTarget("dm-1").interaction);
  const second = withTarget("dm-1");
  await interactionCreate.execute(context, second.interaction);
  expect(textOf(second.edits[0])).toContain("l'a reçue 3 fois dans cette conversation");

  // Une autre conversation privée repart de zéro, et un serveur aussi : les compteurs sont séparés.
  const other = withTarget("dm-2");
  await interactionCreate.execute(context, other.interaction);
  expect(textOf(other.edits[0])).toContain(messages.social.interact.received("<@ami>", 1, true));
  expect(await context.socialService.interact(GUILD, "toi", "ami", "hug")).toMatchObject({ count: 1 });
});

test("hors serveur, toute autre commande est refusée en privé, comme avant", async () => {
  const context = routed();

  for (const [section, subcommand] of [
    ["economy", "balance"],
    ["shop", "view"],
    ["me", "forget"],
    ["server", "info"],
  ] as const) {
    const { interaction, replies, edits } = direct(section, subcommand);

    await interactionCreate.execute(context, interaction);

    expect(isEphemeral(replies[0])).toBe(true);
    expect(textOf(replies[0])).toContain(messages.errors.wrongGuild);
    expect(edits).toEqual([]);
  }
});

test("un membre ne lance pas plus de trois commandes à la fois : la suivante est refusée en privé", async () => {
  const context = routed();
  const open: Array<() => void> = [];
  const blocked = Array.from({ length: MEMBER_COMMANDS_IN_FLIGHT }, () => {
    const { interaction } = slash("economy", "balance");
    const held = interaction as unknown as { reply: (payload: Sent) => Promise<void> };
    held.reply = () => new Promise<void>((resolve) => open.push(resolve));

    return interactionCreate.execute(context, interaction);
  });
  await Bun.sleep(20);

  const { interaction, replies } = slash("economy", "balance");
  await interactionCreate.execute(context, interaction);

  expect(textOf(replies[0])).toContain(messages.errors.busy);
  expect(isEphemeral(replies[0])).toBe(true);

  for (const release of open) {
    release();
  }

  await Promise.all(blocked);
  const after = slash("economy", "balance");
  await interactionCreate.execute(context, after.interaction);

  expect(textOf(after.replies[0])).toContain(messages.economy.balance.title);
});

test("une commande qui tarde est accusée en privé avant le délai de Discord", async () => {
  const context = routed();
  const { interaction } = slash("economy", "balance");
  const calls: string[] = [];
  const slowed = interaction as unknown as { reply: (payload: Sent) => Promise<void>; deferReply: () => Promise<void> };
  slowed.deferReply = async () => void calls.push("defer");
  slowed.reply = async () => {
    await Bun.sleep(AUTO_DEFER_AFTER_MS + 100);
    calls.push("reply");
  };

  await interactionCreate.execute(context, interaction);

  expect(calls).toEqual(["defer", "reply"]);
});

test("pendant l'arrêt du bot, une commande est refusée en privé sans s'exécuter", async () => {
  const context = routed();
  await context.drain.close(0);
  const { interaction, replies } = slash("economy", "daily");

  await interactionCreate.execute(context, interaction);

  expect(isEphemeral(replies[0])).toBe(true);
  expect(textOf(replies[0])).toContain(messages.errors.restarting);
  expect(await context.economyService.history(GUILD, ME)).toEqual([]);
});
