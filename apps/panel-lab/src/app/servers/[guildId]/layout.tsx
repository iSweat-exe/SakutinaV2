import { Suspense, type ReactNode } from "react";
import { GuildSwitcher, GuildSwitcherFallback } from "@/components/shell/guild-switcher";
import { NavLinks } from "@/components/shell/nav-links";
import { TopBar } from "@/components/shell/top-bar";
import { UserMenu, UserMenuFallback } from "@/components/shell/user-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";

type Params = LayoutProps<"/servers/[guildId]">["params"];

/** Coquille d'un serveur : menu à gauche (grand écran) ou en tiroir (petit écran), barre du haut, contenu. */
export default function GuildLayout({ children, params }: LayoutProps<"/servers/[guildId]">) {
  return (
    <TooltipProvider>
      <div className="flex min-h-svh">
        <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-4 border-r bg-sidebar p-4 text-sidebar-foreground md:flex">
          <div className="flex items-center gap-2 px-1">
            <span className="font-display text-lg font-semibold">Sakutina</span>
            <span className="text-xs text-muted-foreground">lab</span>
          </div>
          <Suspense fallback={<GuildSwitcherFallback />}>
            <GuildSwitcher params={params} />
          </Suspense>
          <Separator />
          <ScrollArea className="min-h-0 flex-1">
            <Suspense fallback={null}>
              <SidebarNav params={params} />
            </Suspense>
          </ScrollArea>
          <Suspense fallback={<UserMenuFallback />}>
            <UserMenu />
          </Suspense>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <Suspense fallback={<Skeleton className="h-14 rounded-none" />}>
            <TopBar params={params} />
          </Suspense>
          <div className="flex-1 p-4 md:px-8 md:py-6">{children}</div>
        </div>
      </div>
    </TooltipProvider>
  );
}

async function SidebarNav({ params }: Readonly<{ params: Params }>): Promise<ReactNode> {
  return <NavLinks guildId={(await params).guildId} />;
}
