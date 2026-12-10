import { Box, ClipboardList, FileText, Layers2, CircleUser, History, Sparkles, Eye, Hand, Heart, LayoutGrid, MessageSquareText, ShieldX, ShoppingBag, Star, TrendingUp, Wallet, Zap, type IconComponent } from "runeicons-react";

export type NavItem = Readonly<{ name: string; slug: string; icon: IconComponent; ready: boolean }>;
export type NavGroup = Readonly<{ label: string; items: ReadonlyArray<NavItem> }>;

/** Les pages du panneau actuel ; seules celles marquées `ready` existent déjà dans le lab. */
export const NAV: ReadonlyArray<NavGroup> = [
  { label: "Overview", items: [{ name: "Dashboard", slug: "dashboard", icon: LayoutGrid, ready: true }] },
  {
    label: "Security",
    items: [
      { name: "Anti-Raid", slug: "anti-raid", icon: ShieldX, ready: true },
      { name: "Moderation", slug: "moderation", icon: Hand, ready: false },
      { name: "Phaethon", slug: "phaethon", icon: Eye, ready: false },
    ],
  },
  {
    label: "Economy",
    items: [
      { name: "Balance", slug: "balance", icon: Wallet, ready: true },
      { name: "Casino", slug: "casino", icon: Star, ready: false },
      { name: "Market", slug: "market", icon: TrendingUp, ready: false },
      { name: "Shop", slug: "shop", icon: ShoppingBag, ready: false },
    ],
  },
  {
    label: "Community",
    items: [
      { name: "Profiling", slug: "profiling", icon: CircleUser, ready: false },
      { name: "Social", slug: "social", icon: Heart, ready: false },
      { name: "Community tools", slug: "community", icon: MessageSquareText, ready: false },
      { name: "Random events", slug: "events", icon: Zap, ready: false },
    ],
  },
  {
    label: "Progression",
    items: [
      { name: "XP & levels", slug: "progression", icon: Sparkles, ready: true },
      { name: "Achievements", slug: "achievements", icon: Star, ready: true },
      { name: "Quests", slug: "quests", icon: ClipboardList, ready: true },
      { name: "Jobs", slug: "jobs", icon: Layers2, ready: true },
      { name: "Member history", slug: "history", icon: History, ready: true },
    ],
  },
  { label: "Member side", items: [
      { name: "My achievements", slug: "play/achievements", icon: Star, ready: true },
      { name: "My quests", slug: "play/quests", icon: ClipboardList, ready: true },
      { name: "My jobs", slug: "play/jobs", icon: Layers2, ready: true },
      { name: "What's new", slug: "play/changelog", icon: FileText, ready: true },
    ] },
  { label: "Updates", items: [{ name: "Changelog", slug: "changelog", icon: FileText, ready: true }] },
  { label: "Configuration", items: [{ name: "Modules", slug: "modules", icon: Box, ready: false }] },
];
