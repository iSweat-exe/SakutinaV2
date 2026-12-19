import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SidebarSize } from "./sidebar-size";

/**
 * The four floating panels of the panel: brand (top left), header (top right), menu (bottom left) and content (bottom
 * right, the only part that scrolls). Metrics live in globals.css (`--panel-gap`, `--panel-pad`, `--panel-radius`,
 * `--sidebar-width`). Below lg the brand and menu panels are hidden: the header opens the same menu in a drawer.
 */
export function AppShell({
  brand,
  header,
  nav,
  footer,
  children,
}: Readonly<{ brand: ReactNode; header: ReactNode; nav: ReactNode; footer: ReactNode; children: ReactNode }>) {
  return (
    <div className="app-shell text-foreground">
      <div className="app-brand panel items-center overflow-hidden bg-sidebar text-sidebar-foreground">{brand}</div>
      {header}
      <aside className="app-sidebar panel min-h-0 flex-col gap-2 overflow-hidden bg-sidebar text-sidebar-foreground">
        <ScrollArea className="min-h-0 flex-1">{nav}</ScrollArea>
        <SidebarSize />
        {footer}
      </aside>
      <main className="app-content panel bg-background">
        <div className="min-w-0 sm:p-2 lg:p-3">{children}</div>
      </main>
    </div>
  );
}

/** Frame of a header panel: same height as the brand panel, so the top row stays one height whatever it holds. */
export function HeaderPanel({ children }: Readonly<{ children: ReactNode }>) {
  return <header className="panel panel-bar flex items-center gap-2 bg-background sm:gap-3">{children}</header>;
}

export function HeaderFallback() {
  return <Skeleton className="panel-bar rounded-(--panel-radius)" />;
}
