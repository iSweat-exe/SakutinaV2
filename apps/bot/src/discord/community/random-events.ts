import type { Client, Message, MessageReaction, PartialMessageReaction, PartialUser, User } from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { editPosted, post, replyTo } from "@/discord/ui/replies.ts";
import { parseAnswer, matchesAnswer, HANGMAN_MAX_MISTAKES } from "@/domain/community/challenges.ts";
import { buildEvent, type ActiveEvent, type EventBoard } from "@/domain/community/event-board.ts";
import type { EventPostStore } from "@/domain/community/event-post-store.ts";
import type { CommunityService } from "@/domain/community/community-service.ts";
import { rewardsOf, type EventKind } from "@/domain/community/random-events.ts";
import { levelOf } from "@/domain/community/xp.ts";
import type { GuildService } from "@/domain/guilds/guild-service.ts";
import { forEachConcurrent, GUILD_JOB_CONCURRENCY } from "@/shared/concurrency.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.events;

/** Espace de noms des boutons d'événement ; le « propriétaire » est fixe : le premier qui clique gagne, n'importe qui. */
export const EVENT_NAMESPACE = "ev";
export const EVENT_OWNER = "0";

/** Ce que le gagnant reçoit, en mots : « **100 pièces** et **25 XP** ». */
function describeReward(money: number, xp: number, currency: string): string {
  const parts = [...(money > 0 ? [text.rewardCoins(formatCoins(money, currency))] : []), ...(xp > 0 ? [text.rewardXp(xp)] : [])];

  return text.reward(parts);
}

/** Le panneau d'annonce d'un événement : bouton pour une pluie, question pour un défi, mot masqué pour le pendu. */
export function announcementPanel(event: ActiveEvent, currency: string): Panel {
  const reward = describeReward(event.money, event.xp, currency);

  switch (event.kind) {
    case "money_drop":
      return createPanel({
        category: "community",
        title: text.moneyTitle,
        description: text.money(formatCoins(event.money, currency)),
        rows: [buttonRow(button({ id: encodeId(EVENT_NAMESPACE, "claim", EVENT_OWNER, event.id), label: text.claim, intent: "success" }))],
      });
    case "xp_drop":
      return createPanel({
        category: "community",
        title: text.xpTitle,
        description: text.xp(event.xp),
        rows: [buttonRow(button({ id: encodeId(EVENT_NAMESPACE, "claim", EVENT_OWNER, event.id), label: text.claim, intent: "primary" }))],
      });
    case "math":
      return createPanel({ category: "community", title: text.mathTitle, description: text.math(event.question ?? "", reward) });
    case "hangman":
      return hangmanPanel(event, reward);
    case "unscramble":
      return createPanel({
        category: "community",
        title: text.unscrambleTitle,
        description: text.unscramble(event.question ?? "", reward),
      });
    case "riddle":
      return createPanel({ category: "community", title: text.riddleTitle, description: text.riddle(event.question ?? "", reward) });
    case "typing":
      return createPanel({ category: "community", title: text.typingTitle, description: text.typing(event.question ?? "", reward) });
    case "flag":
      return createPanel({
        category: "community",
        title: text.flagTitle,
        description: text.flag(reward),
        ...(event.image ? { images: [{ url: event.image, description: text.flagAlt }] } : {}),
      });
    case "react":
      return createPanel({ category: "community", title: text.reactTitle, description: text.react(event.emoji ?? "", reward) });
    case "sequence":
      return createPanel({ category: "community", title: text.sequenceTitle, description: text.sequence(event.question ?? "", reward) });
    case "quiz":
      return createPanel({
        category: "community",
        title: text.quizTitle,
        description: text.quiz(event.question ?? "", reward),
        rows: [
          buttonRow(
            ...event.choices.map((choice, index) =>
              button({ id: encodeId(EVENT_NAMESPACE, "pick", EVENT_OWNER, event.id, index), label: choice, intent: "neutral" }),
            ),
          ),
        ],
      });
  }
}

/** Le pendu en cours : le mot masqué, les erreurs restantes et les lettres déjà proposées. */
function hangmanPanel(event: ActiveEvent, reward: string): Panel {
  const game = event.hangman;

  return createPanel({
    category: "community",
    title: text.hangmanTitle,
    description: text.hangman(reward),
    fields: game
      ? [{ name: " ", value: text.hangmanState(game.masked(), HANGMAN_MAX_MISTAKES - game.mistakes, [...game.tried].sort().join(" ")) }]
      : [],
  });
}

function closedPanel(title: string, description: string, tone?: "success" | "warning"): Panel {
  return createPanel({ category: "community", title, description, ...(tone ? { tone } : {}) });
}

type Payer = Pick<HandlerContext, "economyService" | "communityService" | "guildService" | "progressService">;

/**
 * Verse le gain : l'argent sur le budget des salaires du jour (jamais créé), l'XP sur le compte du membre. Renvoie le
 * panneau annonçant le gagnant. Une erreur de paiement ne doit pas faire perdre la victoire : elle est journalisée et
 * le panneau dit alors que rien n'a pu être versé.
 */
export async function settleWinner(
  payer: Payer,
  event: ActiveEvent,
  winnerId: string,
  detail: (winner: string, gained: string) => string,
): Promise<Panel> {
  const { currencyName, salaryBudgetPermille } = await payer.guildService.settings(event.guildId);
  let coins = 0;
  let xp = 0;
  let level: number | null = null;

  if (event.money > 0) {
    coins = await payer.economyService
      .eventReward(event.guildId, winnerId, event.money, `event:${event.id}`, salaryBudgetPermille)
      .catch((error: unknown) => {
        logger.error("Event reward failed", { guildId: event.guildId, error: error instanceof Error ? error.message : String(error) });

        return 0;
      });
  }

  if (event.xp > 0) {
    // Par la progression : l'XP est comptée dans la chronologie du membre, et un niveau franchi paie sa récompense.
    const gain = await payer.progressService.grantXp(event.guildId, winnerId, event.xp, "event");
    xp = event.xp;
    level = levelOf(gain.total) > levelOf(gain.total - event.xp) ? levelOf(gain.total) : null;
  }

  const gained = coins > 0 || xp > 0 ? describeReward(coins, xp, currencyName) : text.nothing;
  const description = coins > 0 || xp > 0 ? detail(`<@${winnerId}>`, gained) : text.nothing;

  return closedPanel(text.wonTitle, level ? `${description}\n${text.levelUp(level)}` : description, "success");
}

type MessageRef = Readonly<{ guildId: string; channelId: string; messageId: string }>;

/** Suppressions qui ont échoué (limite de débit, erreur Discord passagère) : réessayées à chaque passage, 5 fois au plus. */
const failedDeletes: Array<MessageRef & { attempts: number }> = [];
const MAX_DELETE_ATTEMPTS = 5;
const UNKNOWN_MESSAGE = 10008;

/** Supprime le message ; `true` s'il a disparu (supprimé, ou déjà absent, ou salon disparu), `false` s'il faut réessayer. */
async function tryDelete(client: Client, ref: MessageRef): Promise<boolean> {
  try {
    // Le cache du serveur ne contient pas les fils : on interroge Discord à défaut.
    const channel =
      client.guilds.cache.get(ref.guildId)?.channels.cache.get(ref.channelId) ??
      (await client.channels?.fetch(ref.channelId).catch(() => null));

    if (!channel?.isTextBased()) {
      return true;
    }

    await channel.messages.delete(ref.messageId);

    return true;
  } catch (error) {
    if ((error as { code?: number }).code === UNKNOWN_MESSAGE) {
      return true;
    }

    logger.warn("Could not delete the event message", {
      guildId: ref.guildId,
      error: error instanceof Error ? error.message : String(error),
    });

    return false;
  }
}

/** Supprime le message d'un événement que personne n'a remporté : un salon ne garde pas la trace des défis ratés. Un échec est réessayé aux passages suivants. */
async function deleteEvent(client: Client, event: ActiveEvent): Promise<void> {
  if (!event.messageId) {
    return;
  }

  const ref = { guildId: event.guildId, channelId: event.channelId, messageId: event.messageId };

  if (!(await tryDelete(client, ref))) {
    failedDeletes.push({ ...ref, attempts: 1 });
  }
}

/** Réessaie les suppressions ratées ; abandonne un message après 5 essais. */
async function retryFailedDeletes(client: Client): Promise<void> {
  for (const pending of failedDeletes.splice(0)) {
    if (!(await tryDelete(client, pending)) && pending.attempts < MAX_DELETE_ATTEMPTS) {
      failedDeletes.push({ ...pending, attempts: pending.attempts + 1 });
    }
  }
}

/** Remplace le message de l'événement (le bouton disparaît, le mot se complète…). Sans effet si le message n'existe plus. */
async function editEvent(client: Client, event: ActiveEvent, panel: Panel): Promise<void> {
  const channel = client.guilds.cache.get(event.guildId)?.channels.cache.get(event.channelId);

  if (!event.messageId || !channel?.isTextBased()) {
    return;
  }

  await editPosted(channel, event.messageId, panel).catch((error: unknown) =>
    logger.warn("Could not edit the event message", {
      guildId: event.guildId,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
}

/**
 * Au démarrage : les événements en cours vivaient en mémoire, le redémarrage les a perdus et leurs messages ne répondent
 * plus à personne. Ils sont supprimés (un défi n'a pas de suite à donner), puis oubliés.
 */
async function deleteOrphans(client: Client, posts: EventPostStore): Promise<void> {
  try {
    for (const post of await posts.all()) {
      const channel = client.guilds.cache.get(post.guildId)?.channels.cache.get(post.channelId);

      if (channel?.isTextBased()) {
        await channel.messages.delete(post.messageId).catch((error: unknown) =>
          logger.warn("Could not delete an orphaned event message", {
            guildId: post.guildId,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }

      await posts.remove(post.guildId);
    }
  } catch (error) {
    logger.error("Orphaned event cleanup failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

type RunnerDependencies = Readonly<{
  client: Client;
  communityService: CommunityService;
  guildService: GuildService;
  board: EventBoard;
  /** Messages d'événements ouverts avant un redémarrage : nettoyés au premier passage. */
  posts?: EventPostStore;
  guildIds: () => readonly string[];
  random?: () => number;
  now?: () => number;
  /** Planifie une action dans `ms` millisecondes (les tests la remplacent). */
  schedule?: (action: () => void, ms: number) => void;
}>;

/** Marge après l'échéance : `current()` ne rend plus l'événement dès `expiresAt`. */
const EXPIRY_GRACE_MS = 500;

const defaultSchedule = (action: () => void, ms: number): void => void setTimeout(action, ms).unref();

/**
 * Passage périodique (toutes les 30 secondes) : supprime les messages des événements dont le délai est passé (personne n'a gagné), puis lance un événement
 * sur chaque serveur qui en doit un. Un serveur dont les événements sont coupés n'est jamais touché.
 */
export function createEventRunner({
  client,
  communityService,
  guildService,
  board,
  posts,
  guildIds,
  random = Math.random,
  now = Date.now,
  schedule = defaultSchedule,
}: RunnerDependencies): () => Promise<void> {
  let cleaned = posts === undefined;
  /** Le dernier genre lancé par serveur : le suivant est toujours un autre, pour que les derniers venus passent aussi. */
  const lastKind = new Map<string, EventKind>();

  /** Clôt les événements dont le délai est passé et supprime leurs messages. Sûr à appeler à tout moment : `expire` retire chaque événement une seule fois. */
  const sweep = async (): Promise<void> => {
    for (const event of board.expire(now())) {
      await deleteEvent(client, event);
    }
  };

  return async () => {
    if (!cleaned) {
      cleaned = true;
      await deleteOrphans(client, posts!);
    }

    await retryFailedDeletes(client);
    await sweep();

    await forEachConcurrent(guildIds(), GUILD_JOB_CONCURRENCY, async (guildId) => {
      try {
        const { events } = await communityService.settings(guildId);

        if (!events.enabled || !events.channelId || events.kinds.length === 0 || !board.due(guildId, events, now())) {
          return;
        }

        const channel = client.guilds.cache.get(guildId)?.channels.cache.get(events.channelId);

        if (!channel?.isSendable()) {
          logger.warn("Event channel is not available", { guildId, channelId: events.channelId });
          board.postpone(guildId, now(), events);
          return;
        }

        const pool = events.kinds.length > 1 ? events.kinds.filter((candidate) => candidate !== lastKind.get(guildId)) : events.kinds;
        const kind = pool[Math.floor(random() * pool.length)]!;
        const event = buildEvent(kind, guildId, events.channelId, now(), random, rewardsOf(kind, events));
        const { currencyName } = await guildService.settings(guildId);
        const message = await post(channel, announcementPanel(event, currencyName));

        if (event.kind === "react" && event.emoji) {
          // Le bot pose lui-même l'émoji : il n'y a plus qu'à cliquer dessus.
          await message
            .react(event.emoji)
            .catch((error: unknown) =>
              logger.warn("Could not add the event reaction", { guildId, error: error instanceof Error ? error.message : String(error) }),
            );
        }

        lastKind.set(guildId, kind);
        board.open({ ...event, messageId: message.id }, events);
        // Le message disparaît à l'échéance, pas au passage suivant : jusque-là une bonne réponse tardive était ignorée alors que le défi restait affiché.
        schedule(
          () =>
            void sweep().catch((error: unknown) =>
              logger.warn("Event expiry failed", { guildId, error: error instanceof Error ? error.message : String(error) }),
            ),
          Math.max(0, event.expiresAt - now()) + EXPIRY_GRACE_MS,
        );
      } catch (error) {
        board.postpone(guildId, now(), { intervalMinutes: 60 });
        logger.error("Random event failed", { guildId, error: error instanceof Error ? error.message : String(error) });
      }
    });
  };
}

/**
 * Un message du salon de l'événement en cours : réponse au calcul, lettre ou mot du pendu. Les autres messages ne sont
 * jamais touchés (le contenu est lu, comparé, puis oublié : rien n'est conservé).
 */
export async function handleEventMessage(context: HandlerContext, message: Message<true>): Promise<void> {
  const { eventBoard: board } = context;
  const event = board.current(message.guildId);

  if (!event || event.channelId !== message.channelId || !event.messageId) {
    return;
  }

  if (event.kind === "math" || event.kind === "sequence") {
    if (parseAnswer(message.content) !== event.answer || !board.close(event.guildId, event.id)) {
      return;
    }

    await conclude(context, message, event, (winner, gained) => text.wonAnswer(winner, String(event.answer), gained));

    return;
  }

  if (event.kind === "unscramble" || event.kind === "riddle" || event.kind === "typing" || event.kind === "flag") {
    if (!matchesAnswer(message.content, event.answers) || !board.close(event.guildId, event.id)) {
      return;
    }

    const answer = event.answers[0] ?? "";

    await conclude(context, message, event, (winner, gained) => text.wonAnswer(winner, answer, gained));

    return;
  }

  const game = event.kind === "hangman" ? event.hangman : null;

  if (!game) {
    return;
  }

  const guess = game.guess(message.content);

  if (guess.kind === "ignored" || guess.kind === "repeat") {
    return;
  }

  if (guess.kind === "won") {
    if (board.close(event.guildId, event.id)) {
      await conclude(context, message, event, (winner, gained) => text.wonWord(winner, game.word, gained));
    }

    return;
  }

  if (guess.kind === "lost") {
    if (board.close(event.guildId, event.id)) {
      await deleteEvent(message.client, event);
    }

    return;
  }

  const { currencyName } = await context.guildService.settings(event.guildId);
  await editEvent(message.client, event, hangmanPanel(event, describeReward(event.money, event.xp, currencyName)));
}

/** Gagnant d'un défi : le gain est versé, le message d'origine est supprimé (seule la victoire reste dans le salon) et la victoire est annoncée en réponse au message gagnant. */
async function conclude(
  context: HandlerContext,
  message: Message<true>,
  event: ActiveEvent,
  detail: (winner: string, gained: string) => string,
): Promise<void> {
  const panel = await settleWinner(context, event, message.author.id, detail);

  await deleteEvent(message.client, event);
  await replyTo(message, panel).catch((error: unknown) =>
    logger.warn("Could not announce the event winner", {
      guildId: event.guildId,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
}

/**
 * Une réaction sur le message de l'événement « premier à réagir » : la première avec le bon émoji gagne, le message
 * devient l'annonce de la victoire.
 */
export async function handleEventReaction(
  context: HandlerContext,
  reaction: MessageReaction | PartialMessageReaction,
  user: User | PartialUser,
): Promise<void> {
  const guildId = reaction.message.guildId;
  const event = guildId ? context.eventBoard.current(guildId) : null;

  if (!event || event.kind !== "react" || user.bot || reaction.message.id !== event.messageId || reaction.emoji.name !== event.emoji) {
    return;
  }

  if (!context.eventBoard.close(event.guildId, event.id)) {
    return;
  }

  const panel = await settleWinner(context, event, user.id, text.won);

  await editEvent(reaction.message.client, event, panel);
}
