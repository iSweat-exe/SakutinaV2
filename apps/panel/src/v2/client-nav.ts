import type { IconName } from "./icon";
import type { ShellNav } from "./shell";
import { SLUG_AREA, type Levels } from "@/lib/panel-db/permissions/areas";

type Page = readonly [label: string, slug: string, icon: IconName];

const GROUPS: ReadonlyArray<readonly [id: string, label: string, pages: ReadonlyArray<Page>]> = [
  [
    "security",
    "Security",
    [
      ["Anti-Raid", "anti-raid", "shield"],
      ["Moderation", "moderation", "gavel"],
      ["Phaethon", "phaethon", "eye"],
      ["Auto-Mod", "auto-mod", "bolt"],
    ],
  ],
  [
    "economy",
    "Economy",
    [
      ["Balance", "balance", "coins"],
      ["Casino", "casino", "dice"],
      ["Market", "market", "chart"],
      ["Shop", "shop", "bag"],
      ["Activity", "activity", "pulse"],
    ],
  ],
  [
    "community",
    "Community",
    [
      ["Profiling", "profiling", "user"],
      ["Social", "social", "heart"],
      ["Community tools", "community", "grid"],
      ["Random events", "events", "sparkle"],
      ["Onboarding", "onboarding", "door"],
      ["Invites", "invites", "link"],
      ["Presence", "presence", "signal"],
      ["Tickets", "tickets", "ticket"],
      ["Roles", "roles", "users"],
      ["Messages", "messages", "message"],
      ["Automation", "automation", "flow"],
    ],
  ],
  [
    "progression",
    "Progression",
    [
      ["XP & levels", "progression", "star"],
      ["Achievements", "achievements", "trophy"],
      ["Quests", "quests", "target"],
      ["Jobs", "jobs", "briefcase"],
      ["Member history", "history", "clock"],
    ],
  ],
  [
    "member",
    "Member side",
    [
      ["My achievements", "play/achievements", "trophy"],
      ["My quests", "play/quests", "target"],
      ["My jobs", "play/jobs", "briefcase"],
      ["What's new", "play/changelog", "sparkle"],
    ],
  ],
  ["updates", "Updates", [["Changelog", "changelog", "doc"]]],
];

/** Pages already rebuilt in V2 live under `/v2`; the others still open the current panel until they are migrated. */
const MIGRATED: ReadonlySet<string> = new Set([
  "dashboard",
  "play/achievements",
  "play/quests",
  "play/jobs",
  "play/changelog",
  "presence",
  "activity",
  "market",
  "modules",
  "jobs",
  "achievements",
  "invites",
  "auto-mod",
  "onboarding",
  "changelog",
  "automation",
  "profiling",
  "social",
  "community",
  "events",
  "tickets",
  "roles",
  "messages",
  "progression",
  "quests",
  "history",
  "anti-raid",
  "moderation",
  "phaethon",
  "balance",
  "casino",
  "shop",
]);

const hrefOf = (guildId: string, slug: string) => (MIGRATED.has(slug) ? `/v2/servers/${guildId}/${slug}` : `/servers/${guildId}/${slug}`);

/** The client panel's menu for one server; a page whose area is locked for the administrator is marked `locked`. */
export function buildClientNav(guildId: string, levels: Levels | null): ShellNav {
  const page = ([label, slug, icon]: Page) => {
    const area = SLUG_AREA[slug];
    return { href: hrefOf(guildId, slug), label, icon, locked: Boolean(area && levels?.[area] === "none") };
  };

  return {
    top: [page(["Dashboard", "dashboard", "home"])],
    groups: GROUPS.map(([id, label, pages]) => ({ id, label, items: pages.map(page) })),
    bottom: [page(["Modules", "modules", "sliders"])],
  };
}
