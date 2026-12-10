/** Le message d'un événement aléatoire ouvert : retenu hors mémoire pour qu'un redémarrage puisse le nettoyer. */
export type EventPost = Readonly<{ guildId: string; channelId: string; messageId: string }>;

/** Persistance des messages d'événements en cours (au plus un par serveur). Aucune donnée de membre. */
export interface EventPostStore {
  save(post: EventPost): Promise<void>;

  /** Oublie le message du serveur : l'événement est clos (gagné, expiré, perdu). */
  remove(guildId: string): Promise<void>;

  /** Les messages restés ouverts : au démarrage, ce sont ceux d'événements que le redémarrage a perdus. */
  all(): Promise<readonly EventPost[]>;
}
