export type EngagementSettings = Readonly<{
  guildId: string;
  starboardChannelId: string | null;
  starboardThreshold: number;
  starboardEmoji: string;
  birthdayChannelId: string | null;
  birthdayRoleId: string | null;
}>;

export type Sticky = Readonly<{ guildId: string; channelId: string; content: string; lastMessageId: string | null }>;

export type Birthday = Readonly<{
  guildId: string;
  memberId: string;
  month: number;
  day: number;
  year: number | null;
  /** Jour UTC (`AAAA-MM-JJ`) où l'anniversaire a été souhaité pour la dernière fois. */
  lastCelebrated: string | null;
  roleGiven: boolean;
}>;

export type StarboardPost = Readonly<{ guildId: string; sourceMessageId: string; boardMessageId: string; stars: number }>;

export type GiveawayStatus = "open" | "ended" | "cancelled";

export type Giveaway = Readonly<{
  id: string;
  guildId: string;
  channelId: string;
  messageId: string | null;
  hostId: string;
  prize: string;
  /** Pièces par gagnant, payées par la réserve du serveur à la fin ; 0 pour un lot sans pièces. */
  coins: number;
  winners: number;
  requiredRoleId: string | null;
  endsAt: Date;
  status: GiveawayStatus;
  winnerIds: readonly string[];
}>;

export type NewGiveaway = Readonly<Omit<Giveaway, "id" | "messageId" | "status" | "winnerIds">>;
