import type { Tint } from "@/components/kit/tint";
import { Activity, Box, Clock, Code, Layers2, Server, Terminal, TrendingUp, TriangleAlert, type IconComponent } from "runeicons-react";

export type DevNavItem = Readonly<{ name: string; href: string; icon: IconComponent }>;
export type DevNavGroup = Readonly<{ label: string; tint: Tint; items: ReadonlyArray<DevNavItem> }>;

/** The pages of the developer area, grouped like the server menu so the two shells feel the same. */
export const DEV_NAV: ReadonlyArray<DevNavGroup> = [
  { label: "Overview", tint: "violet", items: [{ name: "Overview", href: "/dev", icon: Code }] },
  {
    label: "Health",
    tint: "rose",
    items: [
      { name: "Errors", href: "/dev/errors", icon: TriangleAlert },
      { name: "Background jobs", href: "/dev/jobs", icon: Clock },
      { name: "Availability", href: "/dev/uptime", icon: Activity },
      { name: "Shards", href: "/dev/shards", icon: Layers2 },
    ],
  },
  {
    label: "Usage",
    tint: "blue",
    items: [
      { name: "Commands", href: "/dev/commands", icon: Terminal },
      { name: "Servers", href: "/dev/servers", icon: Server },
      { name: "Growth", href: "/dev/growth", icon: TrendingUp },
    ],
  },
  { label: "Data", tint: "amber", items: [{ name: "Database", href: "/dev/database", icon: Box }] },
];
