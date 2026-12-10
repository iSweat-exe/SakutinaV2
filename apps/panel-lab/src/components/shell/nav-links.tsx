"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NAV } from "./nav";

/** Menu de gauche : un `Button` ghost par page, la page courante en `secondary`. */
export function NavLinks({ guildId }: Readonly<{ guildId: string }>) {
  const pathname = usePathname();

  return (
    <nav aria-label="Server" className="flex flex-col gap-4">
      {NAV.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <p className="px-3 text-xs font-medium text-muted-foreground">{group.label}</p>
          {group.items.map((item) => {
            const href = `/servers/${guildId}/${item.slug}`;
            const active = pathname === href;
            const Icon = item.icon;

            if (!item.ready) {
              return (
                <Button key={item.slug} variant="ghost" className="justify-start" disabled>
                  <Icon />
                  {item.name}
                  <Badge variant="outline" className="ml-auto">
                    Soon
                  </Badge>
                </Button>
              );
            }

            return (
              <Button key={item.slug} asChild variant={active ? "secondary" : "ghost"} className={cn("justify-start")}>
                <Link href={href} aria-current={active ? "page" : undefined}>
                  <Icon />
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
