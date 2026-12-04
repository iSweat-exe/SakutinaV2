import { expect, test } from "bun:test";

import { PermissionFlagsBits } from "discord.js";

import { sendSuggestionCommand, VOTE_DOWN, VOTE_UP } from "@/discord/commands/suggestion/send.ts";
import { decideVote, enforceSuggestionVote } from "@/discord/community/suggestion-votes.ts";
import { messages } from "@/discord/messages.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { DEFAULT_COMMUNITY_SETTINGS, SUGGESTION_COOLDOWN_MS } from "@/domain/community/community-types.ts";
import { GUILD, ME, OTHER, commandInteraction, createContext, isEphemeral, user, type Sent } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

const CHANNEL = "suggestions";
const IDEA = "Ajouter un salon pour les captures d'écran du week-end.";

/** Un serveur dont le salon de suggestions accepte (ou non) les messages du bot ; `posted` garde ce qu'il a reçu. */
function serverWith(writable: boolean) {
  const posted: Sent[] = [];
  const reactions: string[] = [];
  const message = { id: "message-1", react: async (emoji: string) => void reactions.push(emoji) };
  const channel = {
    isSendable: () => true,
    permissionsFor: () => ({ has: (flags: bigint[]) => writable && flags.includes(PermissionFlagsBits.SendMessages) }),
    send: async (payload: Sent) => {
      posted.push(payload);

      return message;
    },
  };
  const guild = {
    members: { me: {} },
    channels: { cache: new Map([[CHANNEL, channel]]), fetch: async () => null },
  };

  return { guild, posted, reactions };
}

async function openSuggestions(context: HandlerContext, enabled = true) {
  const store = (context.communityService as unknown as { store: { configured: Map<string, unknown> } }).store;
  store.configured.set(GUILD, { ...DEFAULT_COMMUNITY_SETTINGS, suggestions: { enabled, channelId: CHANNEL } });
}

const send = (context: HandlerContext, guild: unknown, as = user(ME, "Moi")) => {
  const call = commandInteraction({ strings: { text: IDEA }, as, guild });

  return sendSuggestionCommand.execute(call.fake, context, { role: "member" }).then(() => call);
};

test("suggestions fermées : refus en privé, rien n'est publié", async () => {
  const { context } = createContext();
  const server = serverWith(true);

  const call = await send(context, server.guild);

  expect(isEphemeral(call.replies[0])).toBe(true);
  expect(textOf(call.replies[0])).toContain(messages.suggestion.off);
  expect(server.posted).toEqual([]);
});

test("une suggestion est publiée sans nom, avec 👍 et 👎, et confirmée en privé", async () => {
  const { context, communityStore } = createContext();
  await openSuggestions(context);
  const server = serverWith(true);

  const call = await send(context, server.guild);

  expect(server.posted).toHaveLength(1);
  expect(textOf(server.posted[0])).toContain(IDEA);
  // Personne n'est nommé ni mentionné : ni l'identifiant, ni le nom de l'auteur.
  expect(textOf(server.posted[0])).not.toContain(ME);
  expect(textOf(server.posted[0])).not.toContain("Moi");
  expect((server.posted[0] as { allowedMentions?: unknown }).allowedMentions).toEqual({ parse: [] });
  expect(server.reactions).toEqual([VOTE_UP, VOTE_DOWN]);
  expect(isEphemeral(call.replies[0])).toBe(true);
  expect(textOf(call.replies[0])).toContain(messages.suggestion.sent(`<#${CHANNEL}>`));
  // Le bot garde l'auteur de son côté, mais pas le texte.
  expect(communityStore.suggestions).toHaveLength(1);
  expect(communityStore.suggestions[0]).toMatchObject({ guildId: GUILD, authorId: ME, channelId: CHANNEL, messageId: "message-1" });
  expect(JSON.stringify(communityStore.suggestions)).not.toContain("captures");
});

test("un délai sépare deux suggestions du même membre, pas celles de deux membres", async () => {
  const { context } = createContext();
  await openSuggestions(context);
  const server = serverWith(true);

  await send(context, server.guild);
  const again = await send(context, server.guild);

  expect(isEphemeral(again.replies[0])).toBe(true);
  expect(textOf(again.replies[0])).toContain("Vous pourrez envoyer une autre suggestion dans");
  expect(server.posted).toHaveLength(1);

  await send(context, server.guild, user(OTHER, "Autre"));
  expect(server.posted).toHaveLength(2);
});

test("salon où le bot ne peut pas écrire : rien n'est publié ni enregistré, le délai ne court pas", async () => {
  const { context, communityStore } = createContext();
  await openSuggestions(context);
  const server = serverWith(false);

  const call = await send(context, server.guild);

  expect(textOf(call.replies[0])).toContain(messages.suggestion.unavailable(`<#${CHANNEL}>`));
  expect(server.posted).toEqual([]);
  expect(communityStore.suggestions).toEqual([]);
});

test("votes : 👍 ou 👎 seulement, un seul par membre, jamais pour sa propre suggestion", () => {
  expect(decideVote("auteur", "autre", VOTE_UP)).toEqual({ removeOwn: false, removeOpposite: VOTE_DOWN });
  expect(decideVote("auteur", "autre", VOTE_DOWN)).toEqual({ removeOwn: false, removeOpposite: VOTE_UP });
  expect(decideVote("auteur", "auteur", VOTE_UP)).toEqual({ removeOwn: true, removeOpposite: null });
  expect(decideVote("auteur", "autre", "🎉")).toBeNull();
});

/** Une réaction posée par `voter` sur `messageId`, avec ce que le bot retire. */
function react(options: { messageId: string; authorIsBot: boolean; voter: string; emoji: string }) {
  const removed: string[] = [];
  const opposite = options.emoji === VOTE_UP ? VOTE_DOWN : VOTE_UP;
  const message = {
    id: options.messageId,
    author: { id: options.authorIsBot ? "bot" : "humain" },
    reactions: { cache: new Map([[opposite, { users: { remove: async (id: string) => void removed.push(`${opposite}:${id}`) } }]]) },
  };
  const reaction = { emoji: { name: options.emoji }, users: { remove: async (id: string) => void removed.push(`${options.emoji}:${id}`) } };

  return { removed, message: message as never, reaction: reaction as never, voter: { id: options.voter } as never };
}

test("voter : l'autre vote du membre est retiré, sa propre suggestion refusée, les autres messages ignorés", async () => {
  const { context, communityService } = createContext();
  await communityService.recordSuggestion(GUILD, "auteur", CHANNEL, "suggestion-1");

  const swap = react({ messageId: "suggestion-1", authorIsBot: true, voter: "lecteur", emoji: VOTE_UP });
  await enforceSuggestionVote(context.communityService, "bot", swap.message, swap.reaction, swap.voter);
  expect(swap.removed).toEqual([`${VOTE_DOWN}:lecteur`]);

  const own = react({ messageId: "suggestion-1", authorIsBot: true, voter: "auteur", emoji: VOTE_UP });
  await enforceSuggestionVote(context.communityService, "bot", own.message, own.reaction, own.voter);
  expect(own.removed).toEqual([`${VOTE_UP}:auteur`]);

  // Un message du bot qui n'est pas une suggestion, et un message d'un humain : intouchés.
  for (const options of [
    { messageId: "autre-message", authorIsBot: true },
    { messageId: "suggestion-1", authorIsBot: false },
  ]) {
    const ignored = react({ ...options, voter: "auteur", emoji: VOTE_UP });
    await enforceSuggestionVote(context.communityService, "bot", ignored.message, ignored.reaction, ignored.voter);
    expect(ignored.removed).toEqual([]);
  }
});

test("le bot qui ne peut pas retirer une réaction ne plante pas", async () => {
  const { context, communityService } = createContext();
  await communityService.recordSuggestion(GUILD, "auteur", CHANNEL, "suggestion-1");
  const own = react({ messageId: "suggestion-1", authorIsBot: true, voter: "auteur", emoji: VOTE_UP });
  (own.reaction as { users: { remove: () => Promise<void> } }).users.remove = async () => {
    throw new Error("Missing Permissions");
  };

  await enforceSuggestionVote(context.communityService, "bot", own.message, own.reaction, own.voter);
});

test("le délai est celui du service", () => {
  expect(SUGGESTION_COOLDOWN_MS).toBe(5 * 60_000);
});
