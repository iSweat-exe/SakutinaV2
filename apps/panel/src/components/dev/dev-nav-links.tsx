"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TINT } from "@/components/kit/tint";
import { Button } from "@/components/ui/button";
import { DEV_NAV } from "./dev-nav";

/** Left menu of /dev: same look as the server menu, the current page in `secondary`. */
export function DevNavLinks({ supreme = false }: Readonly<{ supreme?: boolean }>) {
  return <DevNavList supreme={supreme} pathname={usePathname()} />;
}

/** The menu while the session loads: no current page, and no hook, so pages with a dynamic segment can still prerender. */
export function DevNavFallback() {
  return <DevNavList supreme={false} pathname="" />;
}

function DevNavList({ supreme, pathname }: Readonly<{ supreme: boolean; pathname: string }>) {
  const groups = DEV_NAV.map((group) => ({ ...group, items: group.items.filter((item) => supreme || !item.supremeOnly) })).filter(
    (group) => group.items.length > 0,
  );

  return (
    <nav aria-label="Developer" className="flex flex-col gap-4">
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <p className="px-3 text-xs font-medium text-muted-foreground">{group.label}</p>
          {group.items.map((item) => {
            const active = pathname === item.href || (item.href !== "/dev" && pathname.startsWith(`${item.href}/`));
            const Icon = item.icon;

            return (
              <Button key={item.href} asChild variant={active ? "secondary" : "ghost"} className="justify-start">
                <Link href={item.href} aria-current={active ? "page" : undefined}>
                  <span className={TINT[group.tint].text}>
                    <Icon />
                  </span>
                  {item.name}
                </Link>
              </Button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
