import "server-only";
import { callGuildFunction } from "../rpc";
import {
  parseAutomod,
  parseCustomMessages,
  parseOnboarding,
  parseRolePanels,
  parseTickets,
  type Automod,
  type AutomodSettings,
  type CustomMessageInput,
  type CustomMessages,
  type Onboarding,
  type OnboardingSettings,
  type RolePanelInput,
  type RolePanels,
  type Tickets,
  type TicketsSettings,
} from "./tools-schema";

/**
 * The server tools (tickets, welcome, auto-moderation, role panels, custom messages) of one server, with the signed-in user's
 * session. Throws PanelForbiddenError / PanelDataError. Every write is validated by the database (the caller manages the
 * server, every channel, role and category is one the bot knows) and logged in the audit trail with its author; each returns
 * the page as it is now. Reads cookies: call them behind <Suspense>.
 */
export const getTickets = (guildId: string): Promise<Tickets> => callGuildFunction("panel_tickets", guildId, {}, parseTickets);

export const setTickets = (guildId: string, change: TicketsSettings): Promise<Tickets> =>
  callGuildFunction(
    "panel_set_tickets",
    guildId,
    {
      p_settings: {
        enabled: change.enabled,
        category_id: change.categoryId,
        support_role_ids: [...change.supportRoleIds],
        log_channel_id: change.logChannelId,
        max_open: change.maxOpen,
        panel_title: change.panelTitle,
        panel_text: change.panelText,
      },
    },
    parseTickets,
  );

export const getOnboarding = (guildId: string): Promise<Onboarding> => callGuildFunction("panel_onboarding", guildId, {}, parseOnboarding);

export const setOnboarding = (guildId: string, change: OnboardingSettings): Promise<Onboarding> =>
  callGuildFunction(
    "panel_set_onboarding",
    guildId,
    {
      p_settings: {
        welcome_enabled: change.welcomeEnabled,
        welcome_channel_id: change.welcomeChannelId,
        welcome_message: change.welcomeMessage,
        farewell_enabled: change.farewellEnabled,
        farewell_channel_id: change.farewellChannelId,
        farewell_message: change.farewellMessage,
        dm_enabled: change.dmEnabled,
        dm_message: change.dmMessage,
        auto_role_ids: [...change.autoRoleIds],
      },
    },
    parseOnboarding,
  );

export const getAutomod = (guildId: string): Promise<Automod> => callGuildFunction("panel_automod", guildId, {}, parseAutomod);

export const setAutomod = (guildId: string, change: AutomodSettings): Promise<Automod> =>
  callGuildFunction(
    "panel_set_automod_rules",
    guildId,
    {
      p_settings: {
        spam: change.spam,
        links: change.links,
        words: change.words,
        mentions: change.mentions,
        caps: change.caps,
        invites: change.invites,
        banned_words: [...change.bannedWords],
        mute_minutes: change.muteMinutes,
        exempt_role_ids: [...change.exemptRoleIds],
        log_channel_id: change.logChannelId,
      },
    },
    parseAutomod,
  );

export const getRolePanels = (guildId: string): Promise<RolePanels> => callGuildFunction("panel_role_panels", guildId, {}, parseRolePanels);

/** Creates (no id) or replaces a role panel; the bot publishes or updates its message within seconds. */
export const setRolePanel = (guildId: string, panel: RolePanelInput): Promise<RolePanels> =>
  callGuildFunction(
    "panel_set_role_panel",
    guildId,
    {
      p_panel: {
        ...(panel.id ? { id: panel.id } : {}),
        title: panel.title,
        description: panel.description,
        channel_id: panel.channelId,
        mode: panel.mode,
        kind: panel.kind,
        max_roles: panel.maxRoles,
        items: panel.items.map((item) => ({
          role_id: item.roleId,
          label: item.label,
          duration_seconds: item.durationSeconds,
          emoji: item.emoji,
        })),
      },
    },
    parseRolePanels,
  );

export const deleteRolePanel = (guildId: string, id: string): Promise<RolePanels> =>
  callGuildFunction("panel_delete_role_panel", guildId, { p_id: id }, parseRolePanels);

/** Publishes a fresh message for the menu, in its channel. */
export const postRolePanel = (guildId: string, id: string): Promise<RolePanels> =>
  callGuildFunction("panel_post_role_panel", guildId, { p_id: id }, parseRolePanels);

/** The roles given to everyone who joins (shared with the Welcome page). */
export const setAutoRoles = (guildId: string, roleIds: readonly string[]): Promise<RolePanels> =>
  callGuildFunction("panel_set_auto_roles", guildId, { p_roles: [...roleIds] }, parseRolePanels);

export const getCustomMessages = (guildId: string): Promise<CustomMessages> =>
  callGuildFunction("panel_custom_messages", guildId, {}, parseCustomMessages);

export const setCustomMessage = (guildId: string, item: CustomMessageInput): Promise<CustomMessages> =>
  callGuildFunction(
    "panel_set_custom_message",
    guildId,
    {
      p_item: {
        ...(item.id ? { id: item.id } : {}),
        name: item.name,
        trigger: item.trigger,
        match: item.match,
        response: item.response,
        enabled: item.enabled,
        cooldown_seconds: item.cooldownSeconds,
      },
    },
    parseCustomMessages,
  );

export const deleteCustomMessage = (guildId: string, id: string): Promise<CustomMessages> =>
  callGuildFunction("panel_delete_custom_message", guildId, { p_id: id }, parseCustomMessages);
