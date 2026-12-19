"use client";

import { usePathname } from "next/navigation";
import { TINT } from "@/components/kit/tint";
import { NavFrame, NavGroupLabel, NavItem } from "@/components/shell/nav-item";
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
    <NavFrame label="Developer">
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <NavGroupLabel>{group.label}</NavGroupLabel>
          {group.items.map((item) => {
            const active = pathname === item.href || (item.href !== "/dev" && pathname.startsWith(`${item.href}/`));
            const Icon = item.icon;

            return (
              <NavItem
                key={item.href}
                href={item.href}
                active={active}
                label={item.name}
                icon={
                  <span className={TINT[group.tint].text}>
                    <Icon />
                  </span>
                }
              />
            );
          })}
        </div>
      ))}
    </NavFrame>
  );
}
