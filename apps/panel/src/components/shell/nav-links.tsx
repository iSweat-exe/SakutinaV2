"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "runeicons-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TINT } from "@/components/kit/tint";
import { SLUG_AREA } from "@/lib/panel-db/permissions/areas";
import type { Levels } from "@/lib/panel-db/permissions/areas";
import { NAV } from "./nav";

/**
 * Menu de gauche : un `Button` ghost par page, la page courante en `secondary`. Une page dont la zone est verrouillée pour
 * l'administrateur (`levels`) reste visible, grisée avec un cadenas : la base refuse de toute façon ses données.
 */
export function NavLinks({ guildId, levels }: Readonly<{ guildId: string; levels?: Levels | null }>) {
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

            const area = SLUG_AREA[item.slug];

            if (area && levels?.[area] === "none") {
              return (
                <Button
                  key={item.slug}
                  variant="ghost"
                  className="justify-start"
                  disabled
                  title="Locked: ask the supreme administrator for access"
                >
                  <Icon />
                  <span className="flex-1 text-left">{item.name}</span>
                  <Lock size={14} aria-label="Locked" />
                </Button>
              );
            }

            if (!item.ready) {
              return (
                <Button key={item.slug} variant="ghost" className="justify-start" disabled title="Not built yet">
                  <Icon />
                  {item.name}
                </Button>
              );
            }

            return (
              <Button key={item.slug} asChild variant={active ? "secondary" : "ghost"} className={cn("justify-start")}>
                <Link href={href} aria-current={active ? "page" : undefined}>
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
