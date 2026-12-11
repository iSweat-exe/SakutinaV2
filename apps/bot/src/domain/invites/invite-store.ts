/** Un membre arrivé par une invitation connue. */
export type InviteJoin = Readonly<{ memberId: string; inviterId: string; code: string | null; joinedAt: Date }>;

/** Le compteur d'un membre qui invite : combien sont arrivés, combien sont restés, combien sont repartis. */
export type InviterStats = Readonly<{ inviterId: string; joined: number; left: number }>;

/** Persistance du compteur d'invitations : des identifiants et des dates, jamais de contenu. */
export interface InviteStore {
  /**
   * Note l'arrivée d'un membre. Un membre qui revient remplace sa ligne : il ne compte jamais deux fois, ni pour deux
   * inviteurs. `inviterId` est `null` quand l'invitation n'a pas pu être attribuée (la ligne sert alors au départ).
   */
  recordJoin(guildId: string, memberId: string, inviterId: string | null, code: string | null, at: Date): Promise<void>;

  /** Note le départ d'un membre arrivé par invitation. */
  recordLeave(guildId: string, memberId: string, at: Date): Promise<void>;

  /** Le compteur d'un membre (zéros s'il n'a invité personne). */
  statsOf(guildId: string, inviterId: string): Promise<InviterStats>;

  /** Qui a invité ce membre (`null` : arrivée sans invitation connue). */
  inviterOf(guildId: string, memberId: string): Promise<string | null>;

  /** Les derniers membres arrivés grâce à cet inviteur, du plus récent au plus ancien, avec leur état (présent ou reparti). */
  invitedBy(
    guildId: string,
    inviterId: string,
    limit: number,
  ): Promise<ReadonlyArray<Readonly<{ memberId: string; joinedAt: Date; present: boolean }>>>;

  /** Les membres qui ont le plus invité (arrivés encore présents d'abord). */
  top(guildId: string, limit: number): Promise<readonly InviterStats[]>;

  /** `/me forget` : le membre disparaît des arrivées, et son nom disparaît des invitations qu'il a faites. */
  forget(guildId: string, memberId: string): Promise<void>;
}
