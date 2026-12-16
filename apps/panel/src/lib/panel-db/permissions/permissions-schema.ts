/** Shapes returned by `panel_permissions`, `panel_supreme_permissions` and `panel_supreme_set_permissions`, and their validation (no I/O). */
import { AREAS, isArea, type Area, type Level, type Levels } from "./areas";

/** What the signed-in administrator may do in each area of one server. */
export type Permissions = Readonly<{
  /** The supreme administrator is never restricted. */
  supreme: boolean;
  /** A permissions row limits this administrator; without one, access is complete (as before permissions existed). */
  restricted: boolean;
  levels: Levels;
}>;

const isLevel = (value: unknown): value is Level => value === "none" || value === "view" || value === "manage";

/** Validates the JSON of `panel_permissions`; `null` for anything that does not have the expected shape. */
export function parsePermissions(value: unknown): Permissions | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;
  const raw = typeof v.levels === "object" && v.levels !== null ? (v.levels as Record<string, unknown>) : null;

  if (typeof v.supreme !== "boolean" || typeof v.restricted !== "boolean" || !raw) {
    return null;
  }

  const levels = {} as Record<Area, Level>;

  for (const area of AREAS) {
    if (!isLevel(raw[area])) {
      return null;
    }

    levels[area] = raw[area];
  }

  return { supreme: v.supreme, restricted: v.restricted, levels };
}

/** One administrator of a server as the supreme administrator sees them. `permissions` is `null` when unrestricted. */
export type ManagedAdmin = Readonly<{
  discordId: string;
  role: "admin" | "owner";
  name: string | null;
  avatar: string | null;
  supreme: boolean;
  /** Raw list: `area` (view) and `area.manage` (view and change). */
  permissions: ReadonlyArray<string> | null;
}>;

export type SupremeGuild = Readonly<{ id: string; name: string | null; memberCount: number }>;

export type SupremePermissions = Readonly<{
  areas: ReadonlyArray<Area>;
  guilds: ReadonlyArray<SupremeGuild>;
  guildId: string | null;
  admins: ReadonlyArray<ManagedAdmin>;
}>;

/** The level a raw permission list gives for one area. */
export function levelOf(permissions: ReadonlyArray<string> | null, area: Area): Level {
  if (permissions === null || permissions.includes(`${area}.manage`)) {
    return "manage";
  }

  return permissions.includes(area) ? "view" : "none";
}

/** The raw list for one level per area: `manage` also lists the plain area, as the database stores it. */
export function permissionList(levels: Readonly<Record<Area, Level>>): string[] {
  return AREAS.flatMap((area) => (levels[area] === "manage" ? [area, `${area}.manage`] : levels[area] === "view" ? [area] : []));
}

const DISCORD_ID = /^\d{5,25}$/;

/** Validates the JSON of `panel_supreme_permissions`; `null` for anything that does not have the expected shape. */
export function parseSupremePermissions(value: unknown): SupremePermissions | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (!Array.isArray(v.areas) || !Array.isArray(v.guilds) || !Array.isArray(v.admins)) {
    return null;
  }

  if (!(v.areas as unknown[]).every(isArea) || (v.guild_id !== null && typeof v.guild_id !== "string")) {
    return null;
  }

  const guilds: SupremeGuild[] = [];

  for (const item of v.guilds as unknown[]) {
    const g = item as Record<string, unknown> | null;

    if (!g || typeof g.id !== "string" || !DISCORD_ID.test(g.id) || typeof g.member_count !== "number") {
      return null;
    }

    guilds.push({ id: g.id, name: typeof g.name === "string" && g.name ? g.name : null, memberCount: g.member_count });
  }

  const admins: ManagedAdmin[] = [];

  for (const item of v.admins as unknown[]) {
    const a = item as Record<string, unknown> | null;
    const permissions = a?.permissions;

    if (
      !a ||
      typeof a.discord_id !== "string" ||
      !DISCORD_ID.test(a.discord_id) ||
      (a.role !== "admin" && a.role !== "owner") ||
      typeof a.supreme !== "boolean" ||
      (permissions !== null && !(Array.isArray(permissions) && permissions.every((entry) => typeof entry === "string")))
    ) {
      return null;
    }

    admins.push({
      discordId: a.discord_id,
      role: a.role,
      name: typeof a.name === "string" && a.name.trim() ? a.name : null,
      avatar: typeof a.avatar === "string" && a.avatar ? a.avatar : null,
      supreme: a.supreme,
      permissions: permissions === null ? null : (permissions as string[]),
    });
  }

  return { areas: v.areas as Area[], guilds, guildId: (v.guild_id as string | null) ?? null, admins };
}
