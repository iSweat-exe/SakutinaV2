/** Un rôle que le bot voit sur un serveur : proposé dans le panneau (rôles d'accueil, panneaux de rôles, support). */
export type GuildRoleEntry = Readonly<{
  roleId: string;
  name: string;
  color: number;
  position: number;
  /** Le bot peut le donner : rôle ordinaire, sous le sien, sans permission d'administration. */
  assignable: boolean;
}>;

export type GuildCategoryEntry = Readonly<{ categoryId: string; name: string; position: number }>;

export type TicketSettings = Readonly<{
  guildId: string;
  enabled: boolean;
  categoryId: string | null;
  supportRoleIds: readonly string[];
  logChannelId: string | null;
  maxOpen: number;
  panelTitle: string;
  panelText: string;
}>;

export type Ticket = Readonly<{
  id: string;
  guildId: string;
  number: number;
  channelId: string;
  openerId: string;
  status: "open" | "closed";
  createdAt: Date;
  closedAt: Date | null;
  closedBy: string | null;
}>;

export type OnboardingSettings = Readonly<{
  guildId: string;
  welcomeEnabled: boolean;
  welcomeChannelId: string | null;
  welcomeMessage: string;
  farewellEnabled: boolean;
  farewellChannelId: string | null;
  farewellMessage: string;
  dmEnabled: boolean;
  dmMessage: string;
  autoRoleIds: readonly string[];
}>;

export type RolePanelItem = Readonly<{ roleId: string; label: string }>;

export type RolePanel = Readonly<{
  id: string;
  guildId: string;
  title: string;
  description: string;
  channelId: string;
  messageId: string | null;
  mode: "toggle" | "single";
  status: "pending" | "posted" | "failed" | "removing";
  items: readonly RolePanelItem[];
}>;

export type CustomMessage = Readonly<{
  id: string;
  guildId: string;
  name: string;
  trigger: string;
  matchKind: "exact" | "contains" | "starts";
  response: string;
  enabled: boolean;
  cooldownSeconds: number;
}>;

export function defaultTicketSettings(guildId: string): TicketSettings {
  return {
    guildId,
    enabled: false,
    categoryId: null,
    supportRoleIds: [],
    logChannelId: null,
    maxOpen: 1,
    panelTitle: "Support",
    panelText: "Un souci, une question ? Ouvrez un ticket : l'équipe vous répondra dans un salon privé.",
  };
}

export function defaultOnboardingSettings(guildId: string): OnboardingSettings {
  return {
    guildId,
    welcomeEnabled: false,
    welcomeChannelId: null,
    welcomeMessage: "Bienvenue {user} sur {server} ! Vous êtes le membre n°{count}.",
    farewellEnabled: false,
    farewellChannelId: null,
    farewellMessage: "{name} a quitté {server}.",
    dmEnabled: false,
    dmMessage: "Bienvenue sur {server} ! Prenez le temps de lire les règles.",
    autoRoleIds: [],
  };
}
