"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/icon";
import { useGuildHref } from "@/lib/guild-href";
import { NAV_GROUPS, SIDES, sideOf, type NavSide } from "@/lib/nav";
import { cn } from "@/lib/cn";

const ITEM =
  "flex min-h-10 items-center gap-2.5 rounded-[10px] border px-2.5 text-sm font-medium no-underline group-data-[collapsed=true]/side:justify-center max-lg:min-h-11";

function Groups({ side, children }: Readonly<{ side: NavSide; children: (item: (typeof NAV_GROUPS)[NavSide][number]["items"][number]) => React.ReactNode }>) {
  return (
    <nav
      aria-label={side === "play" ? "Player sections" : "Server sections"}
      className="-mx-1.5 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-1.5 [scrollbar-color:var(--color-line-strong)_transparent] [scrollbar-width:thin]"
    >
      {NAV_GROUPS[side].map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <span className="px-2.5 text-xs font-medium tracking-[0.04em] text-muted group-data-[collapsed=true]/side:hidden">
            {group.label}
          </span>
          {group.items.map(children)}
        </div>
      ))}
    </nav>
  );
}

/**
 * Pages of the server being viewed. Reads the URL (server id, current page): on a dynamic
 * route this must render inside <Suspense>, with {@link GuildNavFallback} as the static shell.
 */
export function GuildNav() {
  const pathname = usePathname();
  const guildHref = useGuildHref();
  const side = sideOf(pathname);

  return (
    <>
      <SideSwitch side={side} />
      <Groups side={side}>
      {(item) => {
        const href = guildHref(item.href);
        const active = pathname === href;

        return (
          <Link
            key={item.href}
            href={href}
            aria-label={item.name}
            aria-current={active ? "page" : undefined}
            className={cn(
              ITEM,
              "hover:bg-[#1f1f22]",
              active ? "border-line-strong bg-selected text-white" : "border-transparent bg-transparent text-fg-dim",
            )}
          >
            <Icon name={item.icon} className={active ? "text-accent" : "text-muted"} />
            <span className="group-data-[collapsed=true]/side:hidden">{item.name}</span>
          </Link>
        );
      }}
      </Groups>
    </>
  );
}

/** Management and Player: the two sides of the panel. Icons only when the sidebar is collapsed. */
function SideSwitch({ side }: Readonly<{ side: NavSide }>) {
  const guildHref = useGuildHref();

  return <SideSwitchView side={side} hrefOf={(page) => guildHref(page)} />;
}

/** The switch itself; without `hrefOf` (before the URL is known) the two sides are shown without links. */
function SideSwitchView({ side, hrefOf }: Readonly<{ side: NavSide; hrefOf?: (page: string) => string }>) {
  return (
    <nav aria-label="Panel side" className="grid flex-none grid-cols-2 gap-1 rounded-xl border border-line bg-raised p-1 group-data-[collapsed=true]/side:grid-cols-1">
      {SIDES.map((entry) => {
        const current = entry.side === side;
        const classes = cn(
          "flex min-h-9 items-center justify-center gap-1.5 rounded-[9px] border px-2 text-[13px] font-semibold no-underline max-lg:min-h-11",
          current ? "border-line-strong bg-selected text-white" : "border-transparent bg-transparent text-fg-dim hover:text-white",
        );
        const content = (
          <>
            <Icon name={entry.icon} size={16} className={current ? "text-accent" : "text-muted"} />
            <span className="group-data-[collapsed=true]/side:hidden">{entry.name}</span>
          </>
        );

        return hrefOf ? (
          <Link key={entry.side} href={hrefOf(entry.href)} aria-label={entry.name} aria-current={current ? "page" : undefined} className={classes}>
            {content}
          </Link>
        ) : (
          <span key={entry.side} aria-hidden="true" className={classes}>
            {content}
          </span>
        );
      })}
    </nav>
  );
}

/** Same layout without links, shown for the instant before the URL is known. */
export function GuildNavFallback() {
  return (
    <>
      <SideSwitchView side="manage" />
      <Groups side="manage">
      {(item) => (
        <span key={item.href} aria-hidden="true" className={cn(ITEM, "border-transparent text-fg-dim")}>
          <Icon name={item.icon} className="text-muted" />
          <span className="group-data-[collapsed=true]/side:hidden">{item.name}</span>
        </span>
      )}
      </Groups>
    </>
  );
}
