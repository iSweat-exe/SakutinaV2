import type { Panel } from "@/discord/ui/panels.ts";

/** Une ligne à l'eau dans ce processus : le message de la pêche et ses minuteurs. L'état durable (appât, issue) est en base. */
export type LiveCast = {
  readonly guildId: string;
  readonly memberId: string;
  readonly channelId: string;
  readonly messageId: string;
  /** Prénom affiché dans les titres du message. */
  readonly name: string;
  readonly timers: Array<ReturnType<typeof setTimeout>>;
  /** Remplace le contenu du message de la pêche. */
  readonly edit: (panel: Panel) => Promise<void>;
  /** Supprime le message de la pêche (une fois terminée, plus rien n'y répond). */
  readonly remove: () => Promise<void>;
  /** Ajoute la réaction que le joueur doit cliquer. */
  readonly react: () => Promise<void>;
};

const keyOf = (guildId: string, memberId: string) => `${guildId}:${memberId}`;

/**
 * Les lignes de pêche à l'eau, en mémoire : retrouver une ligne depuis le message où le joueur réagit sans toucher la
 * base à chaque réaction d'un salon. Un redémarrage la vide (les lignes en cours sont alors abandonnées et l'appât rendu).
 */
export class FishingBoard {
  private readonly byMember = new Map<string, LiveCast>();
  private readonly byMessage = new Map<string, LiveCast>();

  put(cast: LiveCast): void {
    this.byMember.set(keyOf(cast.guildId, cast.memberId), cast);
    this.byMessage.set(cast.messageId, cast);
  }

  of(guildId: string, memberId: string): LiveCast | undefined {
    return this.byMember.get(keyOf(guildId, memberId));
  }

  /** La ligne du message où quelqu'un vient de réagir. */
  ofMessage(messageId: string): LiveCast | undefined {
    return this.byMessage.get(messageId);
  }

  /** La ligne est terminée : ses minuteurs s'arrêtent et le message n'est plus suivi. */
  release(guildId: string, memberId: string): LiveCast | undefined {
    const cast = this.byMember.get(keyOf(guildId, memberId));

    if (!cast) {
      return undefined;
    }

    for (const timer of cast.timers) {
      clearTimeout(timer);
    }

    this.byMember.delete(keyOf(guildId, memberId));
    this.byMessage.delete(cast.messageId);

    return cast;
  }

  get size(): number {
    return this.byMember.size;
  }

  /** Arrêt du bot : tous les minuteurs sont arrêtés. */
  clear(): void {
    for (const cast of this.byMember.values()) {
      for (const timer of cast.timers) {
        clearTimeout(timer);
      }
    }

    this.byMember.clear();
    this.byMessage.clear();
  }
}
