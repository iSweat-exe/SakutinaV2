import type { IconName } from "./icon";
import type { ShellNav } from "./shell";

type Page = readonly [label: string, href: string, icon: IconName, supremeOnly?: boolean];

const GROUPS: ReadonlyArray<readonly [id: string, label: string, pages: ReadonlyArray<Page>]> = [
  [
    "health",
    "Health",
    [
      ["Errors", "/dev/errors", "alert"],
      ["Background jobs", "/dev/jobs", "clock"],
      ["Availability", "/dev/uptime", "pulse"],
      ["Shards", "/dev/shards", "grid"],
    ],
  ],
  [
    "usage",
    "Usage",
    [
      ["Commands", "/dev/commands", "term"],
      ["Servers", "/dev/servers", "box"],
      ["Growth", "/dev/growth", "chart"],
    ],
  ],
  [
    "product",
    "Product",
    [
      ["Bug reports", "/dev/bugs", "bug"],
      ["TODO", "/dev/todo", "check"],
      ["Embeds", "/v2/dev/embeds", "image"],
    ],
  ],
  ["data", "Data", [["Database", "/dev/database", "db"]]],
  ["access", "Access", [["Permissions", "/dev/permissions", "lock", true]]],
];

/** Pages rebuilt in V2 live under `/v2/dev`; the others still open the current developer area until they are migrated. */
export function buildDevNav(supreme: boolean): ShellNav {
  return {
    top: [{ href: "/dev", label: "Overview", icon: "home" }],
    groups: GROUPS.map(([id, label, pages]) => ({
      id,
      label,
      items: pages.filter(([, , , supremeOnly]) => supreme || !supremeOnly).map(([label, href, icon]) => ({ href, label, icon })),
    })).filter((group) => group.items.length > 0),
    bottom: [{ href: "/servers", label: "Back to client panel", icon: "door" }],
  };
}
