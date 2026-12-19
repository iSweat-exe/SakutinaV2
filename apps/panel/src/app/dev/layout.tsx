import { Suspense, type ReactNode } from "react";
import { DevNavFallback, DevNavLinks } from "@/components/dev/dev-nav-links";
import { Status } from "@/components/kit/status";
import { AppShell, HeaderPanel } from "@/components/shell/app-shell";
import { BotStatus, BotStatusFallback } from "@/components/shell/bot-status";
import { DeveloperGate } from "@/components/shell/developer-gate";
import { MobileNav } from "@/components/shell/mobile-nav";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { UserMenu, UserMenuFallback } from "@/components/shell/user-menu";
import { getIsSupreme } from "@/lib/panel-db/permissions/permissions";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Shell of the developer area (/dev): reserved to the Discord application's team, separate from every server. */
export default function DevLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <TooltipProvider>
      <AppShell
        brand={
          <div className="flex min-w-0 items-center gap-2 px-1">
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-primary font-display text-sm font-semibold text-primary-foreground">
              S
            </span>
            <span className="sb-label font-display text-lg font-semibold">Sakutina</span>
            <Status tint="violet" className="sb-label">
              Developers
            </Status>
          </div>
        }
        header={
          <HeaderPanel>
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
            <span className="min-w-0 truncate font-display text-lg font-semibold lg:hidden">Developers</span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Suspense fallback={<BotStatusFallback />}>
                <BotStatus />
              </Suspense>
              <ThemeToggle />
            </div>
          </HeaderPanel>
        }
        nav={
          <Suspense fallback={<DevNavFallback />}>
            <DevNav />
          </Suspense>
        }
        footer={
          <Suspense fallback={<UserMenuFallback />}>
            <UserMenu />
          </Suspense>
        }
      >
        <div className="flex w-full flex-col gap-6">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <DeveloperGate>{children}</DeveloperGate>
          </Suspense>
        </div>
      </AppShell>
    </TooltipProvider>
  );
}

/** The menu, with the pages only the supreme administrator sees. Reads cookies: rendered inside a <Suspense>. */
async function DevNav() {
  return <DevNavLinks supreme={await getIsSupreme()} />;
}
