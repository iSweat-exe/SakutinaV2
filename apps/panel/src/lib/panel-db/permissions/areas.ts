/** The panel's permission areas and which page belongs to which (no I/O, safe for client components). */

/** Mirrors the `area` values of the database's `panel_function_area`; the database is the one that enforces them. */
export const AREAS = ["moderation", "economy", "shop", "community", "progression", "settings"] as const;
export type Area = (typeof AREAS)[number];

/** `view` reads the area's pages, `manage` also changes them. */
export type Level = "none" | "view" | "manage";
export type Levels = Readonly<Record<Area, Level>>;

export const AREA_INFO: Readonly<Record<Area, Readonly<{ label: string; pages: string }>>> = {
  moderation: { label: "Moderation & security", pages: "Anti-Raid, Anti-Nuke, Verification, Moderation, Phaethon, Auto-Mod, Tickets" },
  economy: { label: "Economy", pages: "Balance, Casino, Market, Activity" },
  shop: { label: "Shop", pages: "Shop" },
  community: {
    label: "Community",
    pages: "Profiling, Social, Community tools, Random events, Onboarding, Invites, Presence, Roles, Messages, Automation",
  },
  progression: { label: "Progression", pages: "XP & levels, Achievements, Quests, Jobs, Member history" },
  settings: { label: "Settings", pages: "Modules, Changelog" },
};

/** The area of each server page (`/servers/<id>/<slug>`). Dashboard and the member-side pages (`play/…`) are open to every administrator. */
export const SLUG_AREA: Readonly<Record<string, Area>> = {
  "anti-raid": "moderation",
  "anti-nuke": "moderation",
  verification: "moderation",
  moderation: "moderation",
  phaethon: "moderation",
  "auto-mod": "moderation",
  tickets: "moderation",
  balance: "economy",
  casino: "economy",
  market: "economy",
  activity: "economy",
  shop: "shop",
  profiling: "community",
  social: "community",
  community: "community",
  events: "community",
  onboarding: "community",
  invites: "community",
  presence: "community",
  roles: "community",
  messages: "community",
  automation: "community",
  progression: "progression",
  achievements: "progression",
  quests: "progression",
  jobs: "progression",
  history: "progression",
  modules: "settings",
  changelog: "settings",
};

/** The area a path such as `/servers/123/casino` belongs to, or `null` (dashboard, member pages, anything else). */
export function areaOfPath(pathname: string): Area | null {
  const slug = /^\/servers\/\d+\/([a-z-]+)(?:\/|$)/.exec(pathname)?.[1];

  return slug ? (SLUG_AREA[slug] ?? null) : null;
}

export const isArea = (value: unknown): value is Area => typeof value === "string" && (AREAS as readonly string[]).includes(value);
