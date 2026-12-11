import {
  HANGMAN_WORDS,
  Hangman,
  makeFlagChallenge,
  makeMathChallenge,
  makeQuiz,
  makeRiddle,
  makeSequenceChallenge,
  REACTION_EMOJIS,
  makeTypingChallenge,
  makeUnscrambleChallenge,
  type TextChallenge,
} from "@/domain/community/challenges.ts";
import type { EventPostStore } from "@/domain/community/event-post-store.ts";
import { EVENT_LIFETIME_MS, type EventKind, type RandomEventSettings } from "@/domain/community/random-events.ts";

/** Un événement en cours : en mémoire seulement, il disparaît avec le processus ; son message est retenu (`event_post`) pour être supprimé au démarrage suivant. */
export type ActiveEvent = Readonly<{
  id: string;
  guildId: string;
  channelId: string;
  kind: EventKind;
  /** Message Discord de l'événement ; `null` entre la création et la publication. */
  messageId: string | null;
  startedAt: number;
  expiresAt: number;
  /** Défi de calcul : la réponse. */
  answer: number | null;
  /** Calcul à faire, mot mélangé, devinette ou phrase à recopier. */
  question: string | null;
  /** Mot mélangé, devinette, course de frappe : les réponses acceptées (la première est celle qu'on affiche). */
  answers: readonly string[];
  /** Drapeau, réaction : l'émoji affiché ou à poser. */
  emoji: string | null;
  /** Drapeau : l'image affichée dans l'annonce. */
  image: string | null;
  /** Quiz : les choix, la position de la bonne réponse et les membres qui ont déjà tenté leur chance (une tentative chacun). */
  choices: readonly string[];
  correct: number;
  tried: Set<string>;
  /** Pendu : la partie. */
  hangman: Hangman | null;
  /** Ce que le gagnant reçoit, fixé au lancement : l'annonce et le paiement disent la même chose, même si le panneau change entre-temps. */
  money: number;
  xp: number;
}>;

/** Prépare un événement du genre donné (question tirée, mot choisi). */
export function buildEvent(
  kind: EventKind,
  guildId: string,
  channelId: string,
  now: number,
  random: () => number,
  rewards: Readonly<{ money: number; xp: number }>,
  newId: () => string = () => crypto.randomUUID().slice(0, 8),
): ActiveEvent {
  const math = kind === "math" ? makeMathChallenge(random) : kind === "sequence" ? makeSequenceChallenge(random) : null;
  const flag = kind === "flag" ? makeFlagChallenge(random) : null;
  const quiz = kind === "quiz" ? makeQuiz(random) : null;
  const text: TextChallenge | null =
    kind === "unscramble"
      ? makeUnscrambleChallenge(random)
      : kind === "riddle"
        ? makeRiddle(random)
        : kind === "typing"
          ? makeTypingChallenge(random)
          : null;
  const word = kind === "hangman" ? HANGMAN_WORDS[Math.floor(random() * HANGMAN_WORDS.length)]! : null;

  return {
    id: newId(),
    guildId,
    channelId,
    kind,
    messageId: null,
    startedAt: now,
    expiresAt: now + EVENT_LIFETIME_MS[kind],
    answer: math?.answer ?? null,
    question: math?.question ?? quiz?.question ?? text?.prompt ?? null,
    answers: flag?.answers ?? text?.answers ?? [],
    emoji: flag?.emoji ?? (kind === "react" ? REACTION_EMOJIS[Math.floor(random() * REACTION_EMOJIS.length)]! : null),
    image: flag?.image ?? null,
    choices: quiz?.choices ?? [],
    correct: quiz?.correct ?? -1,
    tried: new Set(),
    hangman: word ? new Hangman(word) : null,
    money: rewards.money,
    xp: rewards.xp,
  };
}

/**
 * Les événements en cours (au plus un par serveur) et le moment du prochain. Le délai du panneau est un délai moyen : le
 * suivant tombe entre 75 % et 125 % de ce délai après le précédent ; au premier passage d'un serveur (démarrage du bot),
 * le premier événement vient entre 50 % et 100 % du délai, pas tout de suite.
 */
export class EventBoard {
  private readonly active = new Map<string, ActiveEvent>();
  private readonly nextAt = new Map<string, number>();

  constructor(
    private readonly random: () => number = () => Math.random(),
    private readonly now: () => number = Date.now,
    /** Retient le message de l'événement ouvert, pour que le prochain démarrage nettoie un événement perdu. */
    private readonly posts: EventPostStore | null = null,
    private readonly onStoreError: (error: unknown) => void = () => undefined,
  ) {}

  private persist(action: Promise<void> | undefined): void {
    action?.catch(this.onStoreError);
  }

  /** L'événement en cours sur ce serveur ; jamais un événement dont le délai est passé (il attend d'être clos au prochain passage). */
  current(guildId: string): ActiveEvent | null {
    const event = this.active.get(guildId);

    return event && event.expiresAt > this.now() ? event : null;
  }

  /** Est-ce l'heure d'un nouvel événement sur ce serveur ? Jamais tant qu'un autre est en cours. */
  due(guildId: string, settings: Pick<RandomEventSettings, "intervalMinutes">, now: number): boolean {
    if (this.active.has(guildId)) {
      return false;
    }

    const interval = settings.intervalMinutes * 60_000;
    const next = this.nextAt.get(guildId);

    if (next === undefined) {
      this.nextAt.set(guildId, now + Math.floor(interval * (0.5 + this.random() * 0.5)));

      return false;
    }

    return now >= next;
  }

  /** Ouvre l'événement (publié) et fixe l'heure du suivant. */
  open(event: ActiveEvent, settings: Pick<RandomEventSettings, "intervalMinutes">): void {
    this.active.set(event.guildId, event);
    this.postpone(event.guildId, event.startedAt, settings);

    if (event.messageId) {
      this.persist(this.posts?.save({ guildId: event.guildId, channelId: event.channelId, messageId: event.messageId }));
    }
  }

  /** Repousse le prochain événement d'un délai moyen (salon introuvable, publication refusée) : on n'insiste pas à chaque passage. */
  postpone(guildId: string, now: number, settings: Pick<RandomEventSettings, "intervalMinutes">): void {
    this.nextAt.set(guildId, now + Math.floor(settings.intervalMinutes * 60_000 * (0.75 + this.random() * 0.5)));
  }

  /** Remplace l'événement par une version à jour (pendu, message publié). Sans effet s'il n'est plus en cours. */
  update(event: ActiveEvent): void {
    if (this.active.get(event.guildId)?.id === event.id) {
      this.active.set(event.guildId, event);
    }
  }

  /** Clôt l'événement s'il est encore en cours ; `false` si quelqu'un l'a déjà clos. Synchrone : c'est ce qui désigne un seul gagnant. */
  close(guildId: string, id: string): boolean {
    const closed = this.active.get(guildId)?.id === id && this.active.delete(guildId);

    if (closed) {
      this.persist(this.posts?.remove(guildId));
    }

    return closed;
  }

  /** Clôt et renvoie les événements dont le délai est passé. */
  expire(now: number): readonly ActiveEvent[] {
    const expired = [...this.active.values()].filter((event) => event.expiresAt <= now);

    for (const event of expired) {
      this.active.delete(event.guildId);
      this.persist(this.posts?.remove(event.guildId));
    }

    return expired;
  }
}
