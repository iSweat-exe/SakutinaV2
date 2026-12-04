import type { IconName } from "@/lib/icons";

/** `href` is a page of the current server, relative to `/servers/<id>/`. */
export type NavItem = Readonly<{ name: string; href: string; icon: IconName }>;
export type NavGroup = Readonly<{ label: string; items: ReadonlyArray<NavItem> }>;

/**
 * The panel has two sides. Management (`/servers/<id>/manage/…`) is for the people who run the server. Player
 * (`/servers/<id>/play/…`) will let a member do from the browser what they do with the bot: claim their daily reward and
 * work, see their wallet, play the casino. The games are the bot's own, same odds and limits: the panel gives no advantage.
 */
export type NavSide = "manage" | "play";

export type SideLink = Readonly<{ side: NavSide; name: string; href: string; icon: IconName }>;

export const SIDES: ReadonlyArray<SideLink> = [
  { side: "manage", name: "Management", href: "manage/dashboard", icon: "sliders" },
  { side: "play", name: "Player", href: "play", icon: "user" },
];

export const NAV_GROUPS: Readonly<Record<NavSide, ReadonlyArray<NavGroup>>> = {
  manage: [
    { label: "Overview", items: [{ name: "Dashboard", href: "manage/dashboard", icon: "dashboard" }] },
    {
      label: "Security",
      items: [
        { name: "Anti-Raid", href: "manage/anti-raid", icon: "shield" },
        { name: "Moderation", href: "manage/moderation", icon: "ban" },
        { name: "Phaethon", href: "manage/phaethon", icon: "eye" },
      ],
    },
    {
      label: "Economy",
      items: [
        { name: "Balance", href: "manage/balance", icon: "coin" },
        { name: "Casino", href: "manage/casino", icon: "dice" },
        { name: "Market", href: "manage/market", icon: "activity" },
        { name: "Shop", href: "manage/shop", icon: "gift" },
      ],
    },
    {
      label: "Community",
      items: [
        { name: "Profiling", href: "manage/profiling", icon: "user" },
        { name: "Social", href: "manage/social", icon: "heart" },
        { name: "Community tools", href: "manage/community", icon: "chat" },
        { name: "Random events", href: "manage/events", icon: "bolt" },
      ],
    },
    { label: "Configuration", items: [{ name: "Modules", href: "manage/modules", icon: "cube" }] },
  ],
  play: [
    {
      label: "My account",
      items: [
        { name: "Wallet", href: "play", icon: "card" },
        { name: "Daily & work", href: "play/rewards", icon: "clock" },
      ],
    },
    { label: "Games", items: [{ name: "Casino", href: "play/casino", icon: "dice" }] },
  ],
};

/** The side a path of a server belongs to: `/servers/<id>/play/…` is the player side, everything else is management. */
export function sideOf(pathname: string): NavSide {
  return pathname.split("/")[3] === "play" ? "play" : "manage";
}
