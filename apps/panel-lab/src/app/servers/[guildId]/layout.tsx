import { Suspense, type ReactNode } from "react";
import { GuildSwitcher, GuildSwitcherFallback } from "@/components/shell/guild-switcher";
import { MobileNav } from "@/components/shell/mobile-nav";
import { NavLinks } from "@/components/shell/nav-links";
import { UserMenu, UserMenuFallback } from "@/components/shell/user-menu";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Coquille d'un serveur : menu à gauche (grand écran) ou dans un tiroir (petit écran), contenu à droite. */
export default function GuildLayout({ children, params }: LayoutProps<"/servers/[guildId]">) {
  return (
    <TooltipProvider>
      <div className="flex min-h-svh">
        <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-4 border-r bg-sidebar p-4 text-sidebar-foreground md:flex">
          <SidebarBody params={params} />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 items-center gap-3 border-b px-4 md:hidden">
            <Suspense fallback={null}>
              <MobileNavContent params={params} />
            </Suspense>
            <span className="font-semibold">Sakutina</span>
            <Badge variant="outline">Lab</Badge>
          </header>
          <div className="flex-1 p-4 md:p-8">{children}</div>
        </div>
      </div>
    </TooltipProvider>
  );
}

function SidebarBody({ params }: Readonly<{ params: LayoutProps<"/servers/[guildId]">["params"] }>) {
  return (
    <>
      <div className="flex items-center gap-2 px-1">
        <span className="font-semibold">Sakutina</span>
        <Badge variant="outline">Lab</Badge>
      </div>
      <Suspense fallback={<GuildSwitcherFallback />}>
        <GuildSwitcher params={params} />
      </Suspense>
      <Separator />
      <ScrollArea className="min-h-0 flex-1">
        <Suspense fallback={null}>
          <NavWithGuild params={params} />
        </Suspense>
      </ScrollArea>
      <Suspense fallback={<UserMenuFallback />}>
        <UserMenu />
      </Suspense>
    </>
  );
}

async function NavWithGuild({ params }: Readonly<{ params: LayoutProps<"/servers/[guildId]">["params"] }>): Promise<ReactNode> {
  const { guildId } = await params;

  return <NavLinks guildId={guildId} />;
}

async function MobileNavContent({ params }: Readonly<{ params: LayoutProps<"/servers/[guildId]">["params"] }>) {
  const { guildId } = await params;

  return (
    <MobileNav>
      <NavLinks guildId={guildId} />
    </MobileNav>
  );
}
