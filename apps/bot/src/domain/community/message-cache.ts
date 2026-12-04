/**
 * Mémoire à court terme du journal de messages. Le contenu d'un message n'est JAMAIS écrit en base : il vit ici, en
 * mémoire du processus, seulement pour les serveurs qui ont ouvert le journal, et disparaît au redémarrage, après
 * `MESSAGE_TTL_MS`, ou dès que le message est supprimé ou que son auteur fait `/me forget`.
 */
export type CachedMessage = Readonly<{
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  text: string;
  attachments: number;
  createdAt: number;
}>;

/** Durée de garde d'un message : un message supprimé plus tard est journalisé sans son contenu. */
export const MESSAGE_TTL_MS = 24 * 60 * 60_000;
/** Messages gardés par serveur : les plus anciens sortent d'abord. */
export const MAX_MESSAGES_PER_GUILD = 1_000;
/** Texte gardé par message (le reste est coupé : le journal n'affiche de toute façon qu'un extrait). */
export const MAX_CONTENT_LENGTH = 2_000;

export class MessageCache {
  /** Par serveur, dans l'ordre d'arrivée (l'ordre d'insertion d'une `Map` sert à retirer les plus anciens). */
  private readonly guilds = new Map<string, Map<string, CachedMessage>>();

  constructor(
    private readonly maxPerGuild: number = MAX_MESSAGES_PER_GUILD,
    private readonly ttlMs: number = MESSAGE_TTL_MS,
  ) {}

  remember(message: CachedMessage): void {
    const messages = this.guilds.get(message.guildId) ?? new Map<string, CachedMessage>();
    this.guilds.set(message.guildId, messages);

    messages.delete(message.id);
    messages.set(message.id, { ...message, text: message.text.slice(0, MAX_CONTENT_LENGTH) });

    for (const oldest of messages.keys()) {
      if (messages.size <= this.maxPerGuild) {
        break;
      }

      messages.delete(oldest);
    }
  }

  /** Le message gardé, s'il l'est encore. */
  get(guildId: string, messageId: string, now: number): CachedMessage | null {
    const found = this.guilds.get(guildId)?.get(messageId);

    return found && now - found.createdAt <= this.ttlMs ? found : null;
  }

  /** Remplace le contenu d'un message modifié ; renvoie l'ancienne version (`null` si le message n'était pas gardé). */
  edit(guildId: string, messageId: string, text: string, attachments: number, now: number): CachedMessage | null {
    const previous = this.get(guildId, messageId, now);

    if (previous) {
      this.remember({ ...previous, text, attachments });
    }

    return previous;
  }

  /** Retire et renvoie le message (il est supprimé : plus de raison de le garder). */
  take(guildId: string, messageId: string, now: number): CachedMessage | null {
    const found = this.get(guildId, messageId, now);
    this.guilds.get(guildId)?.delete(messageId);

    return found;
  }

  /** `/me forget` : tout ce que ce membre a écrit, sur tous les serveurs. Renvoie le nombre de messages oubliés. */
  forgetMember(authorId: string): number {
    let removed = 0;

    for (const messages of this.guilds.values()) {
      for (const [id, message] of messages) {
        if (message.authorId === authorId) {
          messages.delete(id);
          removed += 1;
        }
      }
    }

    return removed;
  }

  /** Journal fermé ou bot parti : le serveur n'a plus rien en mémoire. */
  forgetGuild(guildId: string): void {
    this.guilds.delete(guildId);
  }

  hasGuild(guildId: string): boolean {
    return this.guilds.has(guildId);
  }

  /** Efface ce qui a dépassé sa durée de garde. Renvoie le nombre de messages effacés. */
  sweep(now: number): number {
    let removed = 0;

    for (const [guildId, messages] of this.guilds) {
      for (const [id, message] of messages) {
        if (now - message.createdAt > this.ttlMs) {
          messages.delete(id);
          removed += 1;
        }
      }

      if (messages.size === 0) {
        this.guilds.delete(guildId);
      }
    }

    return removed;
  }

  get size(): number {
    let total = 0;

    for (const messages of this.guilds.values()) {
      total += messages.size;
    }

    return total;
  }
}
