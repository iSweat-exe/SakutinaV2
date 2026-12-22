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

/** How members pick: a reaction under the message, one button per role, or a dropdown. */
export type RoleMenuKind = "reaction" | "button" | "select";
/** Add or remove, add only, remove only, one at a time. */
export type RoleMenuMode = "toggle" | "add" | "remove" | "single";

export type RolePanelItem = Readonly<{
  roleId: string;
  label: string;
  /** `null`: the role stays. */
  durationSeconds: number | null;
  /** Only used by reaction menus. */
  emoji: string;
}>;

export type RolePanel = Readonly<{
  id: string;
  guildId: string;
  title: string;
  description: string;
  channelId: string;
  messageId: string | null;
  mode: RoleMenuMode;
  kind: RoleMenuKind;
  /** Most roles of this menu one member can hold; 0: no limit. */
  maxRoles: number;
  /** `draft`: never posted, the bot leaves it alone. */
  status: "draft" | "pending" | "posted" | "failed" | "removing";
  /** Where the current message is, which is not `channelId` right after a change of channel. */
  postedChannelId: string | null;
  /** A fresh message was asked for, even though one exists. */
  repost: boolean;
  /** Bumped by every change: a change made while the bot was publishing is not marked as done. */
  revision: number;
  items: readonly RolePanelItem[];
}>;

export type RolePanelSync = Readonly<{
  status: "posted" | "failed";
  /** The message now on Discord; `null`: unchanged. */
  message: Readonly<{ messageId: string; channelId: string }> | null;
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
