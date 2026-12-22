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
      ["Servers", "/dev/servers", "signal"],
      ["Growth", "/dev/growth", "chart"],
    ],
  ],
  [
    "product",
    "Product",
    [
      ["Bug reports", "/dev/bugs", "bug"],
      ["TODO", "/dev/todo", "check"],
      ["Embeds", "/dev/embeds", "doc"],
    ],
  ],
  [
    "data",
    "Data",
    [
      ["Database", "/dev/database", "db"],
      ["Verifications", "/dev/verifications", "shield"],
    ],
  ],
  ["access", "Access", [["Permissions", "/dev/permissions", "lock", true]]],
];

/** Every page of the developer area lives under `/dev`. */
export function buildDevNav(supreme: boolean): ShellNav {
  return {
    top: [{ href: "/dev", label: "Overview", icon: "home", exact: true }],
    groups: GROUPS.map(([id, label, pages]) => ({
      id,
      label,
      defaultOpen: true,
      items: pages.filter(([, , , supremeOnly]) => supreme || !supremeOnly).map(([label, href, icon]) => ({ href, label, icon })),
    })).filter((group) => group.items.length > 0),
    bottom: [{ href: "/servers", label: "Back to client panel", icon: "door", group: "Back" }],
  };
}
