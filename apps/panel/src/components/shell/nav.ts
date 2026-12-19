import type { Tint } from "@/components/kit/tint";
import {
  Box,
  MessageCircle,
  ShieldCheck,
  Tag,
  UserPlus,
  Users,
  ClipboardList,
  FileText,
  GitBranch,
  Layers2,
  CircleUser,
  History,
  Sparkles,
  Eye,
  Hand,
  Heart,
  LayoutGrid,
  MessageSquareText,
  ShieldX,
  ShoppingBag,
  Star,
  TrendingUp,
  Wallet,
  Wifi,
  Zap,
  type IconComponent,
} from "runeicons-react";

export type NavItem = Readonly<{ name: string; slug: string; icon: IconComponent; ready: boolean }>;
export type NavGroup = Readonly<{ label: string; tint: Tint; items: ReadonlyArray<NavItem> }>;

/** Les pages du panneau ; celles qui ne sont pas `ready` s'affichent grisées. */
export const NAV: ReadonlyArray<NavGroup> = [
  { label: "Overview", tint: "blue", items: [{ name: "Dashboard", slug: "dashboard", icon: LayoutGrid, ready: true }] },
  {
    label: "Security",
    tint: "rose",
    items: [
      { name: "Anti-Raid", slug: "anti-raid", icon: ShieldX, ready: true },
      { name: "Moderation", slug: "moderation", icon: Hand, ready: true },
      { name: "Phaethon", slug: "phaethon", icon: Eye, ready: true },
      { name: "Auto-Mod", slug: "auto-mod", icon: ShieldCheck, ready: true },
    ],
  },
  {
    label: "Economy",
    tint: "amber",
    items: [
      { name: "Balance", slug: "balance", icon: Wallet, ready: true },
      { name: "Casino", slug: "casino", icon: Star, ready: true },
      { name: "Market", slug: "market", icon: TrendingUp, ready: true },
      { name: "Shop", slug: "shop", icon: ShoppingBag, ready: true },
      { name: "Activity", slug: "activity", icon: Wifi, ready: true },
    ],
  },
  {
    label: "Community",
    tint: "violet",
    items: [
      { name: "Profiling", slug: "profiling", icon: CircleUser, ready: true },
      { name: "Social", slug: "social", icon: Heart, ready: true },
      { name: "Community tools", slug: "community", icon: MessageSquareText, ready: true },
      { name: "Random events", slug: "events", icon: Zap, ready: true },
      { name: "Onboarding", slug: "onboarding", icon: UserPlus, ready: true },
      { name: "Invites", slug: "invites", icon: Users, ready: true },
      { name: "Presence", slug: "presence", icon: Wifi, ready: true },
      { name: "Tickets", slug: "tickets", icon: Tag, ready: true },
      { name: "Roles", slug: "roles", icon: Users, ready: true },
      { name: "Messages", slug: "messages", icon: MessageCircle, ready: true },
      { name: "Automation", slug: "automation", icon: GitBranch, ready: true },
    ],
  },
  {
    label: "Progression",
    tint: "teal",
    items: [
      { name: "XP & levels", slug: "progression", icon: Sparkles, ready: true },
      { name: "Achievements", slug: "achievements", icon: Star, ready: true },
      { name: "Quests", slug: "quests", icon: ClipboardList, ready: true },
      { name: "Jobs", slug: "jobs", icon: Layers2, ready: true },
      { name: "Member history", slug: "history", icon: History, ready: true },
    ],
  },
  {
    label: "Member side",
    tint: "green",
    items: [
      { name: "My achievements", slug: "play/achievements", icon: Star, ready: true },
      { name: "My quests", slug: "play/quests", icon: ClipboardList, ready: true },
      { name: "My jobs", slug: "play/jobs", icon: Layers2, ready: true },
      { name: "What's new", slug: "play/changelog", icon: FileText, ready: true },
    ],
  },
  { label: "Updates", tint: "blue", items: [{ name: "Changelog", slug: "changelog", icon: FileText, ready: true }] },
  { label: "Configuration", tint: "neutral", items: [{ name: "Modules", slug: "modules", icon: Box, ready: true }] },
];
