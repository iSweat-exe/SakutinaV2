import type {
  CustomMessage,
  GuildCategoryEntry,
  GuildRoleEntry,
  OnboardingSettings,
  RolePanel,
  Ticket,
  TicketSettings,
} from "./tools-types.ts";

/** Stockage des outils de serveur. Les réglages sont écrits par le panneau, le bot les lit. */
export interface ToolsStore {
  replaceRoles(guildId: string, roles: readonly GuildRoleEntry[]): Promise<void>;
  replaceCategories(guildId: string, categories: readonly GuildCategoryEntry[]): Promise<void>;

  ticketSettings(guildId: string): Promise<TicketSettings | null>;
  openTicketsOf(guildId: string, openerId: string): Promise<number>;
  /** Crée un ticket ouvert avec le prochain numéro du serveur. */
  createTicket(input: Readonly<{ guildId: string; channelId: string; openerId: string; at: Date }>): Promise<Ticket>;
  ticketByChannel(channelId: string): Promise<Ticket | null>;
  /** Ferme le ticket ; `null` s'il n'existe pas ou s'il était déjà fermé. */
  closeTicket(channelId: string, closedBy: string, at: Date): Promise<Ticket | null>;
  /** Efface les tickets fermés avant `before` ; renvoie leur nombre. */
  purgeClosedTickets(before: Date): Promise<number>;
  /** `/me forget` : efface les tickets d'un membre. */
  forgetTickets(guildId: string, memberId: string): Promise<number>;

  onboardingSettings(guildId: string): Promise<OnboardingSettings | null>;

  /** Panneaux de rôles à publier, à mettre à jour ou à retirer. */
  rolePanelsToSync(): Promise<readonly RolePanel[]>;
  rolePanel(id: string): Promise<RolePanel | null>;
  markRolePanel(id: string, status: "posted" | "failed", messageId: string | null): Promise<void>;
  deleteRolePanel(id: string): Promise<void>;

  customMessages(guildId: string): Promise<readonly CustomMessage[]>;
}
