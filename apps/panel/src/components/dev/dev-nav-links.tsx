"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TINT } from "@/components/kit/tint";
import { Button } from "@/components/ui/button";
import { DEV_NAV } from "./dev-nav";

/** Left menu of /dev: same look as the server menu, the current page in `secondary`. */
export function DevNavLinks() {
  const pathname = usePathname();

  return (
    <nav aria-label="Developer" className="flex flex-col gap-4">
      {DEV_NAV.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <p className="px-3 text-xs font-medium text-muted-foreground">{group.label}</p>
          {group.items.map((item) => {
            const active = pathname === item.href;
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
