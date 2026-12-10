import { Activity, Ban, Box, Coins, Dices, Eye, Gift, LayoutDashboard, MessagesSquare, ShieldAlert, Sparkles, UserRound, Zap, type LucideIcon } from "lucide-react";

export type NavItem = Readonly<{ name: string; slug: string; icon: LucideIcon; ready: boolean }>;
export type NavGroup = Readonly<{ label: string; items: ReadonlyArray<NavItem> }>;

/** Les pages du panneau actuel ; seules celles marquées `ready` existent déjà dans le lab. */
export const NAV: ReadonlyArray<NavGroup> = [
  { label: "Overview", items: [{ name: "Dashboard", slug: "dashboard", icon: LayoutDashboard, ready: true }] },
  {
    label: "Security",
    items: [
      { name: "Anti-Raid", slug: "anti-raid", icon: ShieldAlert, ready: false },
      { name: "Moderation", slug: "moderation", icon: Ban, ready: false },
      { name: "Phaethon", slug: "phaethon", icon: Eye, ready: false },
    ],
  },
  {
    label: "Economy",
    items: [
      { name: "Balance", slug: "balance", icon: Coins, ready: false },
      { name: "Casino", slug: "casino", icon: Dices, ready: false },
      { name: "Market", slug: "market", icon: Activity, ready: false },
      { name: "Shop", slug: "shop", icon: Gift, ready: false },
    ],
  },
  {
    label: "Community",
    items: [
      { name: "Profiling", slug: "profiling", icon: UserRound, ready: false },
      { name: "Social", slug: "social", icon: Sparkles, ready: false },
      { name: "Community tools", slug: "community", icon: MessagesSquare, ready: false },
      { name: "Random events", slug: "events", icon: Zap, ready: false },
    ],
  },
  { label: "Configuration", items: [{ name: "Modules", slug: "modules", icon: Box, ready: false }] },
];
