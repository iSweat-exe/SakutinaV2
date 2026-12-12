import { Suspense, type ReactNode } from "react";
import { BotStatus, BotStatusFallback } from "@/components/shell/bot-status";
import { DeveloperGate } from "@/components/shell/developer-gate";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { UserMenu, UserMenuFallback } from "@/components/shell/user-menu";
import { Status } from "@/components/kit/status";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Shell of the developer area (/dev): reserved to the Discord application's team, separate from every server. */
export default function DevLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <TooltipProvider>
      <div className="flex min-h-svh flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3 md:px-8">
          <span className="font-display text-lg font-semibold">Sakutina</span>
          <Status tint="violet">Developers only</Status>
          <div className="ml-auto flex items-center gap-2">
            <Suspense fallback={<BotStatusFallback />}>
              <BotStatus />
            </Suspense>
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-4 md:px-8 md:py-6">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <DeveloperGate>{children}</DeveloperGate>
          </Suspense>
        </main>
        <footer className="mx-auto w-full max-w-5xl px-4 pb-6 md:px-8">
          <Suspense fallback={<UserMenuFallback />}>
            <UserMenu />
          </Suspense>
        </footer>
      </div>
    </TooltipProvider>
  );
}
