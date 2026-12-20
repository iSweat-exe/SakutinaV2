import type { IconName } from "./icon";
import type { ShellNav } from "./shell";

type Page = readonly [label: string, href: string, icon: IconName, supremeOnly?: boolean];

const GROUPS: ReadonlyArray<readonly [id: string, label: string, pages: ReadonlyArray<Page>]> = [
  [
    "health",
    "Health",
    [
      ["Errors", "/v2/dev/errors", "alert"],
      ["Background jobs", "/v2/dev/jobs", "clock"],
      ["Availability", "/v2/dev/uptime", "pulse"],
      ["Shards", "/v2/dev/shards", "grid"],
    ],
  ],
  [
    "usage",
    "Usage",
    [
      ["Commands", "/v2/dev/commands", "term"],
      ["Servers", "/v2/dev/servers", "box"],
      ["Growth", "/v2/dev/growth", "chart"],
    ],
  ],
  [
    "product",
    "Product",
    [
      ["Bug reports", "/v2/dev/bugs", "bug"],
      ["To-Do", "/v2/dev/todo", "check"],
      ["Embeds", "/v2/dev/embeds", "image"],
    ],
  ],
  ["data", "Data", [["Database", "/v2/dev/database", "db"]]],
  ["access", "Access", [["Permissions", "/v2/dev/permissions", "lock", true]]],
];

/** Every page of the developer area lives under `/v2/dev`. */
export function buildDevNav(supreme: boolean): ShellNav {
  return {
    top: [{ href: "/v2/dev", label: "Overview", icon: "home", exact: true }],
    groups: GROUPS.map(([id, label, pages]) => ({
      id,
      label,
      items: pages.filter(([, , , supremeOnly]) => supreme || !supremeOnly).map(([label, href, icon]) => ({ href, label, icon })),
    })).filter((group) => group.items.length > 0),
    bottom: [{ href: "/v2/servers", label: "Back to client panel", icon: "door" }],
  };
}
