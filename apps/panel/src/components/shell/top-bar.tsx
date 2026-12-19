import Link from "next/link";
import { Suspense } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";
import { getPermissions } from "@/lib/panel-db/permissions/permissions";
import { HeaderPanel } from "./app-shell";
import { BotStatus, BotStatusFallback } from "./bot-status";
import { CommandPalette } from "./command-palette";
import { GuildSwitcher, GuildSwitcherFallback } from "./guild-switcher";
import { MobileNav } from "./mobile-nav";
import { NavLinks } from "./nav-links";
import { PageTitle } from "./page-title";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu, UserMenuFallback } from "./user-menu";

/** Barre du haut : menu (mobile), fil d'Ariane, recherche (Ctrl K) et état du bot. Lit la session : à rendre dans un <Suspense>. */
export async function TopBar({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const [guilds, permissions] = await Promise.all([getMyGuilds().catch(() => null), getPermissions(guildId).catch(() => null)]);
  const name = (guilds ?? []).find((guild) => guild.id === guildId)?.name ?? `Server ${guildId}`;

  return (
    <HeaderPanel>
      <MobileNav
        top={
          <Suspense fallback={<GuildSwitcherFallback />}>
            <GuildSwitcher params={params} />
          </Suspense>
        }
        bottom={
          <Suspense fallback={<UserMenuFallback />}>
            <UserMenu />
          </Suspense>
        }
      >
        <NavLinks guildId={guildId} levels={permissions?.levels ?? null} />
      </MobileNav>
      <Separator orientation="vertical" className="h-5 lg:hidden" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className="hidden min-w-0 sm:inline-flex">
            <BreadcrumbLink asChild>
              <Link href="/servers" className="max-w-40 truncate md:max-w-64" title={name}>
                {name}
              </Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="hidden sm:block" />
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="truncate">
              <PageTitle />
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <CommandPalette
        guildId={guildId}
        servers={(guilds ?? []).map((guild) => ({ id: guild.id, name: guild.name ?? `Server ${guild.id}` }))}
      />
      <Suspense fallback={<BotStatusFallback />}>
        <BotStatus />
      </Suspense>
      <ThemeToggle />
    </HeaderPanel>
  );
}
