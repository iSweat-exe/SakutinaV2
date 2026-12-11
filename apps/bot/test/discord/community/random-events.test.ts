import { expect, test } from "bun:test";

import { MemoryEventPostStore } from "@/database/in-memory/memory-event-post-store.ts";
import { createEventRunner, handleEventMessage, handleEventReaction } from "@/discord/community/random-events.ts";
import { eventComponents } from "@/discord/components/events.ts";
import { parseId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { HANGMAN_WORDS } from "@/domain/community/challenges.ts";
import { EventBoard } from "@/domain/community/event-board.ts";
import { DEFAULT_COMMUNITY_SETTINGS } from "@/domain/community/community-types.ts";
import { DEFAULT_EVENT_SETTINGS, EVENT_LIFETIME_MS, type EventKind, type RandomEventSettings } from "@/domain/community/random-events.ts";
import { defaultSettings } from "@/domain/guilds/guild-types.ts";
import { GUILD, ME, OTHER, buttonInteraction, createContext, isEphemeral, user, type Sent } from "../../support/fakes.ts";
import { buttonsOf, textOf } from "../../support/panel-text.ts";

const text = messages.events;
const CHANNEL = "salon";
const MINUTE = 60_000;

/** Un serveur dont le salon garde ce qu'on lui envoie (`sent`) et les modifications de messages (`edits`). */
function world(kinds: readonly EventKind[], overrides: Partial<RandomEventSettings> = {}) {
  const setup = createContext();
  const sent: Sent[] = [];
  const edits: { id: string; payload: Sent }[] = [];
  const deletes: string[] = [];
  /** Nombre de suppressions que Discord refuse encore, puis tout repasse. */
  const failures = { left: 0 };
  const scheduled: Array<() => void> = [];
  const reacted: string[] = [];
  const channel = {
    id: CHANNEL,
    isSendable: () => true,
    isTextBased: () => true,
    send: async (payload: Sent) => {
      sent.push(payload);

      return { id: `message-${sent.length}`, react: async (emoji: string) => void reacted.push(emoji) };
    },
    messages: {
      edit: async (id: string, payload: Sent) => void edits.push({ id, payload }),
      delete: async (id: string) => {
        if (failures.left > 0) {
          failures.left -= 1;
          throw new Error("discord indisponible");
        }

        deletes.push(id);
      },
    },
  };
  const client = { guilds: { cache: new Map([[GUILD, { channels: { cache: new Map([[CHANNEL, channel]]) } }]]) } };
  const settings: RandomEventSettings = { ...DEFAULT_EVENT_SETTINGS, enabled: true, channelId: CHANNEL, kinds, ...overrides };
  setup.communityStore.configured.set(GUILD, { ...DEFAULT_COMMUNITY_SETTINGS, events: settings });

  let now = 0;
  // Le tableau et le bot partagent l'horloge du test.
  const posts = new MemoryEventPostStore();
  const board = new EventBoard(
    () => 0.5,
    () => now,
    posts,
  );
  const context = { ...setup.context, eventBoard: board } as HandlerContext;
  const run = createEventRunner({
    client: client as never,
    communityService: setup.communityService,
    guildService: setup.context.guildService,
    board,
    posts,
    guildIds: () => [GUILD],
    random: () => 0,
    now: () => now,
    schedule: (action) => void scheduled.push(action),
  });

  /** Fait passer le temps jusqu'à `minutes` et laisse le bot faire son passage. */
  const at = async (minutes: number) => {
    now = minutes * MINUTE;
    await run();
  };
  const reply: Sent[] = [];
  const message = (content: string, authorId = OTHER, channelId = CHANNEL) =>
    ({
      guildId: GUILD,
      channelId,
      content,
      author: { id: authorId },
      client,
      reply: async (payload: Sent) => void reply.push(payload),
    }) as never;
  const wallet = async (id: string) => (await setup.economyService.getAccount(GUILD, id)).wallet;
  const say = (content: string, authorId?: string, channelId?: string) =>
    handleEventMessage(context, message(content, authorId, channelId));

  return {
    ...setup,
    context,
    eventBoard: board,
    posts,
    failures,
    scheduled,
    sent,
    edits,
    deletes,
    reacted,
    client,
    reply,
    at,
    say,
    wallet,
    settings,
    setNow: (minutes: number) => (now = minutes * MINUTE),
  };
}

/** Lance l'événement : un premier passage amorce le délai, un second (après 46 min) publie. */
async function launch(w: ReturnType<typeof world>) {
  await w.at(0);
  expect(w.sent).toHaveLength(0);
  await w.at(46);
  expect(w.sent).toHaveLength(1);
}

async function click(w: ReturnType<typeof world>, who: string) {
  const id = parseId(buttonsOf(w.sent[0]!)[0]!.custom_id!)!;
  const interaction = buttonInteraction({ as: user(who, `Membre ${who}`) });
  await eventComponents.handle(interaction.fake, w.context, id, { role: "member" });

  return interaction.calls;
}

test("aucun événement tant qu'ils sont coupés, ou sans salon : le bot ne publie rien", async () => {
  const off = world(["math"], { enabled: false });
  await off.at(0);
  await off.at(600);
  expect(off.sent).toHaveLength(0);

  const noChannel = world(["math"], { channelId: null });
  await noChannel.at(0);
  await noChannel.at(600);
  expect(noChannel.sent).toHaveLength(0);

  const noKind = world([]);
  await noKind.at(0);
  await noKind.at(600);
  expect(noKind.sent).toHaveLength(0);
});

test("le premier événement ne part pas au démarrage : il vient après la moitié du délai au moins", async () => {
  const w = world(["money_drop"]);

  await w.at(0);
  await w.at(20);
  expect(w.sent).toHaveLength(0);
  await w.at(46);
  expect(w.sent).toHaveLength(1);
  // Un seul à la fois : tant qu'il est en cours, aucun autre.
  await w.at(47);
  expect(w.sent).toHaveLength(1);
});

test("un salon introuvable : on n'insiste pas à chaque passage", async () => {
  const w = world(["money_drop"], { channelId: "disparu" });

  await w.at(0);
  await w.at(46);
  await w.at(47);
  expect(w.sent).toHaveLength(0);
  expect(w.eventBoard.current(GUILD)).toBeNull();
});

test("pluie de pièces : le premier qui clique ramasse, payé par la réserve ; les autres arrivent trop tard", async () => {
  const w = world(["money_drop"], { moneyReward: 150 });
  const reserve = (await w.economyService.pools(GUILD)).reserve;
  await launch(w);

  expect(textOf(w.sent[0])).toContain(text.moneyTitle);
  expect(textOf(w.sent[0])).toContain(formatCoins(150));
  expect(textOf(w.sent[0])).toContain(text.claim);

  const first = await click(w, OTHER);
  const second = await click(w, ME);

  expect(textOf(first.updates[0])).toContain(`<@${OTHER}>`);
  expect(textOf(first.updates[0])).toContain(formatCoins(150));
  expect(await w.wallet(OTHER)).toBe(150);
  expect((await w.economyService.pools(GUILD)).reserve).toBe(reserve - 150);
  expect(second.updates).toHaveLength(0);
  expect(isEphemeral(second.replies[0])).toBe(true);
  expect(textOf(second.replies[0])).toContain(text.tooLate);
  expect(await w.wallet(ME)).toBe(0);
  expect(w.eventBoard.current(GUILD)).toBeNull();
});

test("deux clics en même temps : un seul gagnant, un seul paiement", async () => {
  const w = world(["money_drop"], { moneyReward: 150 });
  await launch(w);

  const [a, b] = await Promise.all([click(w, OTHER), click(w, ME)]);

  expect(a.updates.length + b.updates.length).toBe(1);
  expect((await w.wallet(OTHER)) + (await w.wallet(ME))).toBe(150);
});

test("pluie d'XP : l'XP va au gagnant et son niveau monte au seuil, sans argent", async () => {
  const w = world(["xp_drop"], { xpReward: 120 });
  await launch(w);

  const calls = await click(w, OTHER);

  expect(textOf(calls.updates[0])).toContain("120 XP");
  expect(textOf(calls.updates[0])).toContain(text.levelUp(1));
  expect(await w.communityService.xp(GUILD, OTHER)).toEqual({ xp: 120, rank: 1 });
  expect(await w.wallet(OTHER)).toBe(0);
});

test("budget des salaires épuisé : le gagnant l'apprend, rien n'est créé", async () => {
  const w = world(["money_drop"]);
  w.guildStore.settings.set(GUILD, { ...defaultSettings(GUILD), salaryBudgetPermille: 0 });
  await launch(w);

  const calls = await click(w, OTHER);

  expect(textOf(calls.updates[0])).toContain(text.nothing);
  expect(await w.wallet(OTHER)).toBe(0);
});

test("un clic sur un événement terminé ou expiré est refusé", async () => {
  const w = world(["money_drop"]);
  await launch(w);
  const id = w.eventBoard.current(GUILD)!.expiresAt;

  w.setNow(0);
  await w.at(id / MINUTE + 1);

  const calls = await click(w, OTHER);
  expect(calls.updates).toHaveLength(0);
  expect(textOf(calls.replies[0])).toContain(text.tooLate);
});

test("défi de calcul : seule la bonne réponse dans le bon salon gagne, pièces et moitié d'XP", async () => {
  const w = world(["math"], { moneyReward: 100, xpReward: 50 });
  await launch(w);

  // 12 + 12 : le tirage fixé à 0 donne toujours la première addition.
  expect(textOf(w.sent[0])).toContain("12 + 12");

  await w.say("23");
  await w.say("bonjour, quelqu'un a la réponse ?");
  await w.say("24", OTHER, "autre-salon");
  expect(w.reply).toHaveLength(0);
  expect(w.eventBoard.current(GUILD)).not.toBeNull();

  await w.say("24");

  expect(textOf(w.reply[0])).toContain(`<@${OTHER}>`);
  expect(textOf(w.reply[0])).toContain("**24**");
  expect(await w.wallet(OTHER)).toBe(100);
  expect((await w.communityService.xp(GUILD, OTHER))?.xp).toBe(25);
  // L'annonce d'origine disparaît : seule la victoire reste dans le salon.
  expect(w.deletes).toEqual(["message-1"]);

  // Plus rien à gagner ensuite.
  await w.say("24", ME);
  expect(w.reply).toHaveLength(1);
  expect(await w.wallet(ME)).toBe(0);
});

test("pendu : chaque proposition met le message à jour, le mot entier ou la dernière lettre gagne", async () => {
  const w = world(["hangman"], { moneyReward: 80, xpReward: 40 });
  await launch(w);
  const word = HANGMAN_WORDS[0]!;

  expect(textOf(w.sent[0])).toContain("_ _ _");

  await w.say(word[0]!);
  expect(w.edits).toHaveLength(1);
  expect(textOf(w.edits[0]!.payload)).toContain(word[0]!);

  // Lettre déjà proposée, bavardage : rien ne bouge.
  await w.say(word[0]!);
  await w.say("on joue à quoi là ?");
  expect(w.edits).toHaveLength(1);

  await w.say("z");
  expect(w.edits).toHaveLength(2);
  expect(textOf(w.edits[1]!.payload)).toContain("**5**");

  await w.say(word, ME);

  expect(textOf(w.reply[0])).toContain(`<@${ME}>`);
  expect(textOf(w.reply[0])).toContain(word);
  expect(await w.wallet(ME)).toBe(80);
  expect((await w.communityService.xp(GUILD, ME))?.xp).toBe(40);
  expect(w.eventBoard.current(GUILD)).toBeNull();
});

test("pendu perdu : le message est supprimé, personne ne gagne", async () => {
  const w = world(["hangman"]);
  await launch(w);
  const word = HANGMAN_WORDS[0]!;
  const wrong = [..."zxwvqk"].filter((letter) => !word.includes(letter));

  for (const letter of wrong.slice(0, 6)) {
    await w.say(letter);
  }

  expect(w.deletes).toEqual(["message-1"]);
  expect(w.reply).toHaveLength(0);
  expect(w.eventBoard.current(GUILD)).toBeNull();
  expect(await w.wallet(OTHER)).toBe(0);
});

test("un événement que personne ne gagne est supprimé à l'heure, sans trace", async () => {
  const w = world(["math"]);
  await launch(w);
  const expiresAt = w.eventBoard.current(GUILD)!.expiresAt;

  await w.at(expiresAt / MINUTE - 0.5);
  expect(w.deletes).toHaveLength(0);

  await w.at(expiresAt / MINUTE + 0.5);
  expect(w.deletes).toEqual(["message-1"]);
  expect(w.edits).toHaveLength(0);
  expect(w.eventBoard.current(GUILD)).toBeNull();
  expect(EVENT_LIFETIME_MS.math).toBe(3 * MINUTE);

  // Une réponse tardive ne gagne rien.
  await w.say("24");
  expect(w.reply).toHaveLength(0);
});

test("mot mélangé, devinette, course de frappe : la bonne réponse (sans accent ni majuscule) gagne", async () => {
  for (const [kind, answer] of [
    ["unscramble", "ordinateur"],
    ["riddle", "Les Pas !"],
    ["typing", "le renard brun saute par dessus le chien paresseux"],
  ] as const) {
    const w = world([kind], { moneyReward: 100, xpReward: 50 });
    await launch(w);

    await w.say("je ne sais pas");
    expect(w.reply).toHaveLength(0);

    await w.say(answer);
    expect(w.reply).toHaveLength(1);
    expect(textOf(w.reply[0])).toContain(text.wonTitle);
    expect(w.eventBoard.current(GUILD)).toBeNull();
  }
});

test("drapeau : le nom du pays gagne, sans accent ni majuscule", async () => {
  const w = world(["flag"]);
  await launch(w);

  expect(w.eventBoard.current(GUILD)!.image).toBe("https://flagcdn.com/w640/fr.png");
  await w.say("allemagne");
  expect(w.reply).toHaveLength(0);
  await w.say("FRANCE");
  expect(w.reply).toHaveLength(1);
  expect(w.deletes).toEqual(["message-1"]);
});

test("complète la suite : le nombre suivant gagne", async () => {
  const w = world(["sequence"]);
  await launch(w);

  // Tirage fixé à 0 : 1, 3, 5, 7, 9, ? → 11.
  expect(textOf(w.sent[0])).toContain("1, 3, 5, 7, 9");
  await w.say("12");
  await w.say("11");
  expect(w.reply).toHaveLength(1);
});

test("quiz : une tentative par membre, la bonne réponse désigne le gagnant", async () => {
  const w = world(["quiz"]);
  await launch(w);
  const buttons = buttonsOf(w.sent[0]!);
  expect(buttons).toHaveLength(4);

  const press = async (who: string, index: number) => {
    const interaction = buttonInteraction({ as: user(who, `Membre ${who}`) });
    await eventComponents.handle(interaction.fake, w.context, parseId(buttons[index]!.custom_id!)!, { role: "member" });

    return interaction.calls;
  };
  const event = w.eventBoard.current(GUILD)!;
  const wrong = (event.correct + 1) % 4;

  expect(textOf((await press(OTHER, wrong)).replies[0])).toContain(text.quizWrong);
  expect(textOf((await press(OTHER, event.correct)).replies[0])).toContain(text.quizAlready);
  expect(w.eventBoard.current(GUILD)).not.toBeNull();

  const win = await press(ME, event.correct);
  expect(win.updates).toHaveLength(1);
  expect(w.eventBoard.current(GUILD)).toBeNull();
  expect(await w.wallet(ME)).toBe(100);
});

test("premier à réagir : le bot pose l'émoji, la première réaction gagne", async () => {
  const w = world(["react"]);
  await launch(w);
  const event = w.eventBoard.current(GUILD)!;
  const reaction = (emoji: string) =>
    ({ message: { id: event.messageId, guildId: GUILD, client: w.client }, emoji: { name: emoji } }) as never;

  await handleEventReaction(w.context, reaction("💀"), { id: OTHER, bot: false } as never);
  expect(w.eventBoard.current(GUILD)).not.toBeNull();

  await handleEventReaction(w.context, reaction(event.emoji!), { id: OTHER, bot: false } as never);
  expect(w.eventBoard.current(GUILD)).toBeNull();
  expect(await w.wallet(OTHER)).toBe(100);
  expect(w.reacted).toEqual([event.emoji!]);
});

test("un mini-jeu que personne ne gagne est aussi supprimé", async () => {
  const w = world(["riddle"]);
  await launch(w);
  const expiresAt = w.eventBoard.current(GUILD)!.expiresAt;

  await w.at(expiresAt / MINUTE + 0.5);
  expect(w.deletes).toEqual(["message-1"]);
});

test("un redémarrage a perdu l'événement en cours : son message, resté sans effet, est supprimé au premier passage", async () => {
  const w = world(["math"]);

  await launch(w);
  await Promise.resolve();

  expect([...w.posts.posts.values()].map((post) => post.messageId)).toEqual(["message-1"]);

  // Nouveau processus : le tableau est vide, mais la ligne de la base reste.
  const restarted = world(["math"]);
  restarted.posts.posts.set(GUILD, { guildId: GUILD, channelId: CHANNEL, messageId: "message-1" });

  await restarted.at(0);

  expect(restarted.deletes).toEqual(["message-1"]);
  expect(restarted.posts.posts.size).toBe(0);
});

test("un événement gagné n'est pas nettoyé au redémarrage : sa ligne a été oubliée dès la victoire", async () => {
  const w = world(["math"]);

  await launch(w);
  await w.say(String(w.eventBoard.current(GUILD)!.answer));
  await Promise.resolve();

  expect(w.posts.posts.size).toBe(0);
});

test("à l'échéance le message disparaît tout de suite, sans attendre le passage suivant", async () => {
  const w = world(["math"]);

  await launch(w);

  expect(w.scheduled).toHaveLength(1);

  w.setNow(46 + 3 + 0.1);
  w.scheduled[0]!();
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(w.deletes).toEqual(["message-1"]);
  expect(w.eventBoard.current(GUILD)).toBeNull();
});

test("une suppression que Discord refuse est réessayée au passage suivant, jusqu'à ce qu'elle passe", async () => {
  const w = world(["math"]);

  await launch(w);
  w.failures.left = 2;
  await w.at(46 + 4);

  expect(w.deletes).toEqual([]);

  await w.at(47 + 4);

  expect(w.deletes).toEqual([]);

  await w.at(48 + 4);

  expect(w.deletes).toEqual(["message-1"]);

  await w.at(49 + 4);

  expect(w.deletes).toEqual(["message-1"]);
});

test("deux événements de suite ne sont jamais du même genre : les derniers venus passent aussi", async () => {
  // random() vaut toujours 0 : sans la règle, le premier genre de la liste sortirait à chaque fois.
  const w = world(["money_drop", "flag", "quiz"]);

  await launch(w);
  // L'événement expire (la pluie dure 2 min), puis le prochain est dû.
  await w.at(50);
  await w.at(120);
  await w.at(200);

  const titles = w.sent.map((panel) => textOf(panel));

  expect(titles.length).toBeGreaterThanOrEqual(2);
  for (let index = 1; index < titles.length; index++) {
    expect(titles[index]).not.toBe(titles[index - 1]);
  }
});
