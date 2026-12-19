"use client";

import { usePathname } from "next/navigation";
import { Lock } from "runeicons-react";
import { Button } from "@/components/ui/button";
import { TINT } from "@/components/kit/tint";
import { SLUG_AREA } from "@/lib/panel-db/permissions/areas";
import type { Levels } from "@/lib/panel-db/permissions/areas";
import { NAV } from "./nav";
import { NavFrame, NavGroupLabel, NavItem } from "./nav-item";

/**
 * Menu de gauche : un `Button` ghost par page, la page courante en `secondary`. Une page dont la zone est verrouillée pour
 * l'administrateur (`levels`) reste visible, grisée avec un cadenas : la base refuse de toute façon ses données.
 */
export function NavLinks({ guildId, levels }: Readonly<{ guildId: string; levels?: Levels | null }>) {
  const pathname = usePathname();

  return (
    <NavFrame label="Server">
      {NAV.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <NavGroupLabel>{group.label}</NavGroupLabel>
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
                  className="w-full justify-start px-3 has-[>svg]:px-3"
                  disabled
                  title="Locked: ask the supreme administrator for access"
                >
                  <Icon />
                  <span className="sb-label flex-1 text-left">{item.name}</span>
                  <span className="sb-label">
                    <Lock size={14} aria-label="Locked" />
                  </span>
                </Button>
              );
            }

            if (!item.ready) {
              return (
                <Button
                  key={item.slug}
                  variant="ghost"
                  className="w-full justify-start px-3 has-[>svg]:px-3"
                  disabled
                  title="Not built yet"
                >
                  <Icon />
                  <span className="sb-label">{item.name}</span>
                </Button>
              );
            }

            return (
              <NavItem
                key={item.slug}
                href={href}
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
