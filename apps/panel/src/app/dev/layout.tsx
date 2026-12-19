import { Suspense, type ReactNode } from "react";
import { DevNavFallback, DevNavLinks } from "@/components/dev/dev-nav-links";
import { Status } from "@/components/kit/status";
import { BotStatus, BotStatusFallback } from "@/components/shell/bot-status";
import { DeveloperGate } from "@/components/shell/developer-gate";
import { MobileNav } from "@/components/shell/mobile-nav";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { UserMenu, UserMenuFallback } from "@/components/shell/user-menu";
import { getIsSupreme } from "@/lib/panel-db/permissions/permissions";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Shell of the developer area (/dev): reserved to the Discord application's team, separate from every server. */
export default function DevLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <TooltipProvider>
      <div className="flex min-h-svh">
        <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-4 border-r bg-sidebar p-4 text-sidebar-foreground md:flex">
          <div className="flex items-center gap-2 px-1">
            <span className="font-display text-lg font-semibold">Sakutina</span>
            <Status tint="violet">Developers</Status>
          </div>
          <Separator />
          <ScrollArea className="min-h-0 flex-1">
            <Suspense fallback={<DevNavFallback />}>
              <DevNav />
            </Suspense>
          </ScrollArea>
          <Suspense fallback={<UserMenuFallback />}>
            <UserMenu />
          </Suspense>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-4 md:px-8 md:py-3">
            <MobileNav
              bottom={
                <Suspense fallback={<UserMenuFallback />}>
                  <UserMenu />
                </Suspense>
              }
            >
              <Suspense fallback={<DevNavFallback />}>
                <DevNav />
              </Suspense>
            </MobileNav>
            <span className="min-w-0 truncate font-display text-lg font-semibold md:hidden">Developers</span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Suspense fallback={<BotStatusFallback />}>
                <BotStatus />
              </Suspense>
              <ThemeToggle />
            </div>
          </header>
          <main className="flex w-full flex-1 flex-col gap-6 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 md:px-8 md:py-6">
            <Suspense fallback={<Skeleton className="h-64 w-full" />}>
              <DeveloperGate>{children}</DeveloperGate>
            </Suspense>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}

/** The menu, with the pages only the supreme administrator sees. Reads cookies: rendered inside a <Suspense>. */
async function DevNav() {
  return <DevNavLinks supreme={await getIsSupreme()} />;
}
