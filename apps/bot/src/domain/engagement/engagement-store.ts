import type {
  Birthday,
  EngagementSettings,
  Giveaway,
  GiveawayStatus,
  NewGiveaway,
  StarboardPost,
  Sticky,
} from "@/domain/engagement/engagement-types.ts";

/** Persistance des messages épinglés, anniversaires, starboard et giveaways. Chaque écriture est atomique. */
export interface EngagementStore {
  settings(guildId: string): Promise<EngagementSettings>;
  saveSettings(settings: EngagementSettings): Promise<void>;

  stickies(guildId: string): Promise<readonly Sticky[]>;
  /** Crée ou remplace le sticky du salon ; `false` si le serveur a déjà `limit` stickies et que celui-ci serait un de plus. */
  saveSticky(guildId: string, channelId: string, content: string, limit: number): Promise<boolean>;
  removeSticky(guildId: string, channelId: string): Promise<boolean>;
  setStickyMessage(guildId: string, channelId: string, messageId: string | null): Promise<void>;

  birthday(guildId: string, memberId: string): Promise<Birthday | null>;
  saveBirthday(guildId: string, memberId: string, month: number, day: number, year: number | null): Promise<void>;
  removeBirthday(guildId: string, memberId: string): Promise<boolean>;
  /** Les anniversaires de ces dates (mois, jour) pas encore souhaités ce jour UTC, tous serveurs, au plus `limit`. */
  birthdaysOn(dates: readonly (readonly [number, number])[], today: string, limit: number): Promise<readonly Birthday[]>;
  markCelebrated(guildId: string, memberId: string, today: string, roleGiven: boolean): Promise<void>;
  /** Les membres dont le rôle d'anniversaire doit être retiré : souhaités avant `today`, rôle donné. */
  expiredBirthdayRoles(today: string, limit: number): Promise<readonly Birthday[]>;
  clearBirthdayRole(guildId: string, memberId: string): Promise<void>;
  /** Les anniversaires d'un serveur (pour la liste), les plus proches d'abord : tout est rendu, tri par l'appelant. */
  birthdays(guildId: string, limit: number): Promise<readonly Birthday[]>;

  starboardPost(guildId: string, sourceMessageId: string): Promise<StarboardPost | null>;
  /** Enregistre le message du starboard d'un message source ; `false` si un autre appel l'a déjà fait (un seul gagne). */
  saveStarboardPost(post: StarboardPost): Promise<boolean>;
  updateStars(guildId: string, sourceMessageId: string, stars: number): Promise<void>;
  /** Retire les traces d'un message source (message supprimé). */
  removeStarboardPost(guildId: string, sourceMessageId: string): Promise<void>;

  createGiveaway(giveaway: NewGiveaway, openLimit: number): Promise<Giveaway | null>;
  setGiveawayMessage(id: string, messageId: string): Promise<void>;
  giveaway(id: string): Promise<Giveaway | null>;
  /** Les giveaways d'un serveur dans cet état, au plus `limit` : les plus proches de leur fin d'abord (ouverts), les plus récents d'abord (terminés). */
  giveawaysOf(guildId: string, status: GiveawayStatus, limit: number): Promise<readonly Giveaway[]>;
  /** Giveaways ouverts dont l'échéance est passée, au plus `limit`, tous serveurs. */
  dueGiveaways(now: Date, limit: number): Promise<readonly Giveaway[]>;
  /** Bascule la participation : `true` quand le membre est maintenant inscrit, `false` quand il s'est retiré. `null` si le giveaway n'est plus ouvert. */
  toggleEntry(giveawayId: string, guildId: string, memberId: string): Promise<boolean | null>;
  entrants(giveawayId: string): Promise<readonly string[]>;
  entryCount(giveawayId: string): Promise<number>;
  /** Clôt un giveaway ouvert avec ses gagnants ; `false` si un autre appel l'a déjà clos ou annulé (un seul gagne). */
  close(id: string, winnerIds: readonly string[]): Promise<boolean>;
  cancel(id: string): Promise<boolean>;
  /** Remplace les gagnants d'un giveaway terminé (tirage de remplacement). */
  setWinners(id: string, winnerIds: readonly string[]): Promise<void>;
  purgeGiveaways(before: Date): Promise<number>;

  /** `/me forget` : l'anniversaire et les participations de ce membre sur ce serveur. */
  forgetMember(guildId: string, memberId: string): Promise<void>;
}
