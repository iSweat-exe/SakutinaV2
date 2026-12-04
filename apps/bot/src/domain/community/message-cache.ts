/**
 * Mémoire à court terme du journal de messages. Le contenu d'un message n'est JAMAIS écrit en base : il vit ici, en
 * mémoire du processus, seulement pour les serveurs qui ont ouvert le journal, et disparaît au redémarrage, après
 * `MESSAGE_TTL_MS`, ou dès que le message est supprimé ou que son auteur fait `/me forget`. Il en va de même des octets
 * des pièces jointes (8 Mo au plus chacune), gardés pour pouvoir les renvoyer si le message est supprimé.
 */
export type CachedFile = Readonly<{ name: string; url: string; size: number; contentType: string | null }>;

export type CachedMessage = Readonly<{
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  text: string;
  /** Les pièces jointes : leur description seulement ; leurs octets (si téléchargés) sont à part, voir `attachData`. */
  files: readonly CachedFile[];
  createdAt: number;
}>;

/** Un message retiré de la mémoire, avec les octets de ses pièces jointes (`null` : non téléchargée, trop grosse ou perdue). */
export type TakenMessage = CachedMessage & Readonly<{ data: readonly (Uint8Array | null)[] }>;

/** Durée de garde d'un message : un message supprimé plus tard est journalisé sans son contenu. */
export const MESSAGE_TTL_MS = 24 * 60 * 60_000;
/** Messages gardés par serveur : les plus anciens sortent d'abord. */
export const MAX_MESSAGES_PER_GUILD = 1_000;
/** Taille maximale d'une pièce jointe gardée en mémoire, et de toutes celles d'un message (limite d'envoi de Discord : 10 Mo). */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_MESSAGE_FILE_BYTES = 8 * 1024 * 1024;
/** Octets de pièces jointes gardés au total, tous serveurs : au-delà, les plus anciennes sont oubliées. */
export const MAX_STORED_BYTES = 64 * 1024 * 1024;
/** Texte gardé par message (le reste est coupé : le journal n'affiche de toute façon qu'un extrait). */
export const MAX_CONTENT_LENGTH = 2_000;

export class MessageCache {
  /** Par serveur, dans l'ordre d'arrivée (l'ordre d'insertion d'une `Map` sert à retirer les plus anciens). */
  private readonly guilds = new Map<string, Map<string, CachedMessage>>();
  /** Octets des pièces jointes, par `<message>#<rang>`, du plus ancien au plus récent. */
  private readonly data = new Map<string, Uint8Array>();
  private storedBytes = 0;

  constructor(
    private readonly maxPerGuild: number = MAX_MESSAGES_PER_GUILD,
    private readonly ttlMs: number = MESSAGE_TTL_MS,
    private readonly maxBytes: number = MAX_STORED_BYTES,
  ) {}

  private dropData(message: CachedMessage): void {
    message.files.forEach((_, index) => {
      const key = `${message.id}#${index}`;
      const bytes = this.data.get(key);

      if (bytes) {
        this.storedBytes -= bytes.byteLength;
        this.data.delete(key);
      }
    });
  }

  /**
   * Garde les octets d'une pièce jointe d'un message qui est encore en mémoire. `false` si le message n'y est plus, si
   * la pièce est trop grosse, ou si le message en dépasserait déjà le total permis.
   */
  attachData(guildId: string, messageId: string, index: number, bytes: Uint8Array, now: number): boolean {
    const message = this.get(guildId, messageId, now);
    const key = `${messageId}#${index}`;

    if (!message || index < 0 || index >= message.files.length || bytes.byteLength > MAX_FILE_BYTES || this.data.has(key)) {
      return false;
    }

    const already = message.files.reduce((sum, _, i) => sum + (this.data.get(`${messageId}#${i}`)?.byteLength ?? 0), 0);

    if (already + bytes.byteLength > MAX_MESSAGE_FILE_BYTES) {
      return false;
    }

    this.data.set(key, bytes);
    this.storedBytes += bytes.byteLength;

    for (const oldest of this.data.keys()) {
      if (this.storedBytes <= this.maxBytes) {
        break;
      }

      this.storedBytes -= this.data.get(oldest)!.byteLength;
      this.data.delete(oldest);
    }

    return this.data.has(key);
  }

  /** Octets gardés en mémoire pour les pièces jointes (contrôle et tests). */
  get bytes(): number {
    return this.storedBytes;
  }

  remember(message: CachedMessage): void {
    const messages = this.guilds.get(message.guildId) ?? new Map<string, CachedMessage>();
    this.guilds.set(message.guildId, messages);

    const previous = messages.get(message.id);

    if (previous) {
      this.dropData(previous);
    }

    messages.delete(message.id);
    messages.set(message.id, { ...message, text: message.text.slice(0, MAX_CONTENT_LENGTH) });

    for (const oldest of messages.keys()) {
      if (messages.size <= this.maxPerGuild) {
        break;
      }

      this.dropData(messages.get(oldest)!);
      messages.delete(oldest);
    }
  }

  /** Le message gardé, s'il l'est encore. */
  get(guildId: string, messageId: string, now: number): CachedMessage | null {
    const found = this.guilds.get(guildId)?.get(messageId);

    return found && now - found.createdAt <= this.ttlMs ? found : null;
  }

  /** Remplace le texte d'un message modifié (ses pièces jointes restent) ; renvoie l'ancienne version (`null` si non gardé). */
  edit(guildId: string, messageId: string, text: string, now: number): CachedMessage | null {
    const previous = this.get(guildId, messageId, now);

    if (previous) {
      this.guilds.get(guildId)?.set(messageId, { ...previous, text: text.slice(0, MAX_CONTENT_LENGTH) });
    }

    return previous;
  }

  /** Retire et renvoie le message (il est supprimé : plus de raison de le garder). */
  take(guildId: string, messageId: string, now: number): TakenMessage | null {
    const found = this.get(guildId, messageId, now);

    if (!found) {
      this.guilds.get(guildId)?.delete(messageId);

      return null;
    }

    const data = found.files.map((_, index) => this.data.get(`${messageId}#${index}`) ?? null);
    this.dropData(found);
    this.guilds.get(guildId)?.delete(messageId);

    return { ...found, data };
  }

  /** `/me forget` : tout ce que ce membre a écrit, sur tous les serveurs. Renvoie le nombre de messages oubliés. */
  forgetMember(authorId: string): number {
    let removed = 0;

    for (const messages of this.guilds.values()) {
      for (const [id, message] of messages) {
        if (message.authorId === authorId) {
          this.dropData(message);
          messages.delete(id);
          removed += 1;
        }
      }
    }

    return removed;
  }

  /** Journal fermé ou bot parti : le serveur n'a plus rien en mémoire. */
  forgetGuild(guildId: string): void {
    for (const message of this.guilds.get(guildId)?.values() ?? []) {
      this.dropData(message);
    }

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
          this.dropData(message);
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
