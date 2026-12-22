/** Shapes returned by the tool functions (`panel_tickets`, `panel_onboarding`, `panel_automod`, `panel_role_panels`, `panel_custom_messages`) and their validation (no I/O). */

export type Channel = Readonly<{ id: string; name: string; category: string | null }>;
export type Role = Readonly<{ id: string; name: string; color: number; assignable: boolean }>;
export type Category = Readonly<{ id: string; name: string }>;

/** What the bot knows of the server and the panel can offer in a picker. */
export type Directory = Readonly<{ channels: readonly Channel[]; roles: readonly Role[]; categories: readonly Category[] }>;

export type Tickets = Directory &
  Readonly<{
    enabled: boolean;
    categoryId: string | null;
    supportRoleIds: readonly string[];
    logChannelId: string | null;
    maxOpen: number;
    panelTitle: string;
    panelText: string;
    openCount: number;
    closed30d: number;
    recent: readonly Readonly<{ number: number; status: "open" | "closed"; createdAt: string; closedAt: string | null }>[];
  }>;

export type TicketsSettings = Pick<
  Tickets,
  "enabled" | "categoryId" | "supportRoleIds" | "logChannelId" | "maxOpen" | "panelTitle" | "panelText"
>;

export type Onboarding = Directory &
  Readonly<{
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

export type OnboardingSettings = Omit<Onboarding, keyof Directory>;

export type Automod = Directory &
  Readonly<{
    spam: boolean;
    links: boolean;
    words: boolean;
    mentions: boolean;
    caps: boolean;
    invites: boolean;
    bannedWords: readonly string[];
    muteMinutes: number;
    exemptRoleIds: readonly string[];
    logChannelId: string | null;
    actions7d: number;
  }>;

export type AutomodSettings = Omit<Automod, keyof Directory | "actions7d">;

export type RoleMenuKind = "reaction" | "button" | "select";
export type RoleMenuMode = "toggle" | "add" | "remove" | "single";

export const ROLE_MENU_MODES: readonly RoleMenuMode[] = ["toggle", "add", "remove", "single"];
export const ROLE_MENU_KINDS: readonly RoleMenuKind[] = ["reaction", "button", "select"];
/** Seconds a role lasts; `null` in an item: permanent. The database accepts only these. */
export const ROLE_MENU_DURATIONS: readonly number[] = [3600, 86_400, 604_800, 2_592_000];
/** The reaction emojis the database accepts, one per role of a menu at most. */
export const ROLE_MENU_EMOJIS: readonly string[] = [..."✅🎮🎨🎵🔔📅⭐🔥💜💙💚💛🎲📚🎬⚽🍕🐱🌙🚀"];

export type RolePanelItem = Readonly<{ roleId: string; label: string; durationSeconds: number | null; emoji: string }>;

/** A role menu to create (no id) or replace. */
export type RolePanelInput = Readonly<{
  id: string | null;
  title: string;
  description: string;
  channelId: string;
  mode: RoleMenuMode;
  kind: RoleMenuKind;
  /** 0: no limit. */
  maxRoles: number;
  items: readonly RolePanelItem[];
}>;

export type RolePanel = Omit<RolePanelInput, "id"> &
  Readonly<{
    id: string;
    status: "draft" | "pending" | "posted" | "failed";
    /** A message of this menu is on Discord. */
    posted: boolean;
  }>;

export type RolePanels = Directory & Readonly<{ panels: readonly RolePanel[]; picks7d: number; autoRoleIds: readonly string[] }>;

export type CustomMessage = Readonly<{
  id: string;
  name: string;
  trigger: string;
  match: "exact" | "contains" | "starts";
  response: string;
  enabled: boolean;
  cooldownSeconds: number;
}>;

export type CustomMessages = Readonly<{ limit: number; items: readonly CustomMessage[] }>;

export type CustomMessageInput = Omit<CustomMessage, "id"> & Readonly<{ id: string | null }>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");
const textOrNull = (value: unknown): string | null | undefined =>
  value === null || value === undefined ? null : typeof value === "string" ? value : undefined;

function list<T>(value: unknown, row: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;

  const items: T[] = [];

  for (const entry of value) {
    const parsed = row(entry);

    if (parsed === null) return null;

    items.push(parsed);
  }

  return items;
}

export function parseDirectory(value: Json): Directory | null {
  const channels = list(value.text_channels, (item) => {
    if (!isObject(item) || typeof item.id !== "string" || typeof item.name !== "string") return null;

    const category = textOrNull(item.category);

    return category === undefined ? null : { id: item.id, name: item.name, category };
  });
  const roles = list(value.roles, (item) =>
    isObject(item) &&
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    isCount(item.color) &&
    typeof item.assignable === "boolean"
      ? { id: item.id, name: item.name, color: item.color, assignable: item.assignable }
      : null,
  );
  const categories = list(value.categories, (item) =>
    isObject(item) && typeof item.id === "string" && typeof item.name === "string" ? { id: item.id, name: item.name } : null,
  );

  return channels && roles && categories ? { channels, roles, categories } : null;
}

export function parseTickets(value: unknown): Tickets | null {
  if (!isObject(value)) return null;

  const directory = parseDirectory(value);
  const category = textOrNull(value.category_id);
  const log = textOrNull(value.log_channel_id);
  const recent = list(value.recent, (item) =>
    isObject(item) &&
    isCount(item.number) &&
    (item.status === "open" || item.status === "closed") &&
    typeof item.created_at === "string" &&
    textOrNull(item.closed_at) !== undefined
      ? {
          number: item.number,
          status: item.status as "open" | "closed",
          createdAt: item.created_at,
          closedAt: textOrNull(item.closed_at) ?? null,
        }
      : null,
  );

  if (
    !directory ||
    !recent ||
    typeof value.enabled !== "boolean" ||
    category === undefined ||
    log === undefined ||
    !isStrings(value.support_role_ids) ||
    !isCount(value.max_open) ||
    typeof value.panel_title !== "string" ||
    typeof value.panel_text !== "string" ||
    !isCount(value.open_count) ||
    !isCount(value.closed_30d)
  )
    return null;

  return {
    ...directory,
    enabled: value.enabled,
    categoryId: category,
    supportRoleIds: value.support_role_ids,
    logChannelId: log,
    maxOpen: value.max_open,
    panelTitle: value.panel_title,
    panelText: value.panel_text,
    openCount: value.open_count,
    closed30d: value.closed_30d,
    recent,
  };
}

export function parseOnboarding(value: unknown): Onboarding | null {
  if (!isObject(value)) return null;

  const directory = parseDirectory(value);
  const welcomeChannel = textOrNull(value.welcome_channel_id);
  const farewellChannel = textOrNull(value.farewell_channel_id);

  if (
    !directory ||
    typeof value.welcome_enabled !== "boolean" ||
    welcomeChannel === undefined ||
    typeof value.welcome_message !== "string" ||
    typeof value.farewell_enabled !== "boolean" ||
    farewellChannel === undefined ||
    typeof value.farewell_message !== "string" ||
    typeof value.dm_enabled !== "boolean" ||
    typeof value.dm_message !== "string" ||
    !isStrings(value.auto_role_ids)
  )
    return null;

  return {
    ...directory,
    welcomeEnabled: value.welcome_enabled,
    welcomeChannelId: welcomeChannel,
    welcomeMessage: value.welcome_message,
    farewellEnabled: value.farewell_enabled,
    farewellChannelId: farewellChannel,
    farewellMessage: value.farewell_message,
    dmEnabled: value.dm_enabled,
    dmMessage: value.dm_message,
    autoRoleIds: value.auto_role_ids,
  };
}

export function parseAutomod(value: unknown): Automod | null {
  if (!isObject(value)) return null;

  const directory = parseDirectory(value);
  const log = textOrNull(value.log_channel_id);

  if (
    !directory ||
    log === undefined ||
    !(["spam", "links", "words", "mentions", "caps", "invites"] as const).every((key) => typeof value[key] === "boolean") ||
    !isStrings(value.banned_words) ||
    !isCount(value.mute_minutes) ||
    !isStrings(value.exempt_role_ids) ||
    !isCount(value.actions_7d)
  )
    return null;

  return {
    ...directory,
    spam: value.spam as boolean,
    links: value.links as boolean,
    words: value.words as boolean,
    mentions: value.mentions as boolean,
    caps: value.caps as boolean,
    invites: value.invites as boolean,
    bannedWords: value.banned_words,
    muteMinutes: value.mute_minutes,
    exemptRoleIds: value.exempt_role_ids,
    logChannelId: log,
    actions7d: value.actions_7d,
  };
}

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => values.includes(value as T);

function parseRolePanelItem(value: unknown): RolePanelItem | null {
  if (!isObject(value) || typeof value.role_id !== "string" || typeof value.label !== "string" || typeof value.emoji !== "string") {
    return null;
  }

  const duration = value.duration_seconds;

  return duration === null || isCount(duration)
    ? { roleId: value.role_id, label: value.label, durationSeconds: duration, emoji: value.emoji }
    : null;
}

export function parseRolePanels(value: unknown): RolePanels | null {
  if (!isObject(value)) return null;

  const directory = parseDirectory(value);
  const panels = list(value.panels, (item): RolePanel | null => {
    if (
      !isObject(item) ||
      typeof item.id !== "string" ||
      typeof item.title !== "string" ||
      typeof item.description !== "string" ||
      typeof item.channel_id !== "string" ||
      !isOneOf(ROLE_MENU_MODES, item.mode) ||
      !isOneOf(ROLE_MENU_KINDS, item.kind) ||
      !isCount(item.max_roles) ||
      typeof item.posted !== "boolean" ||
      !isOneOf(["draft", "pending", "posted", "failed"] as const, item.status)
    )
      return null;

    const items = list(item.items, parseRolePanelItem);

    return items
      ? {
          id: item.id,
          title: item.title,
          description: item.description,
          channelId: item.channel_id,
          mode: item.mode,
          kind: item.kind,
          maxRoles: item.max_roles,
          status: item.status,
          posted: item.posted,
          items,
        }
      : null;
  });
  const autoRoleIds = value.auto_role_ids;

  return directory && panels && isCount(value.picks_7d) && isStrings(autoRoleIds)
    ? { ...directory, panels, picks7d: value.picks_7d, autoRoleIds }
    : null;
}

export function parseCustomMessages(value: unknown): CustomMessages | null {
  if (!isObject(value) || !isCount(value.limit)) return null;

  const items = list(value.items, (item) =>
    isObject(item) &&
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.trigger === "string" &&
    (item.match === "exact" || item.match === "contains" || item.match === "starts") &&
    typeof item.response === "string" &&
    typeof item.enabled === "boolean" &&
    isCount(item.cooldown_seconds)
      ? {
          id: item.id,
          name: item.name,
          trigger: item.trigger,
          match: item.match as "exact" | "contains" | "starts",
          response: item.response,
          enabled: item.enabled,
          cooldownSeconds: item.cooldown_seconds,
        }
      : null,
  );

  return items ? { limit: value.limit, items } : null;
}
