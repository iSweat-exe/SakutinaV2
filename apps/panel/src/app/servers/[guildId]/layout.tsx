import { Suspense, type ReactNode } from "react";
import { PermissionShield } from "@/components/shell/permission-shield";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPermissions } from "@/lib/panel-db/permissions/permissions";
import { AppShell, HeaderFallback } from "@/components/shell/app-shell";
import { GuildSwitcher, GuildSwitcherFallback } from "@/components/shell/guild-switcher";
import { NavLinks } from "@/components/shell/nav-links";
import { TopBar } from "@/components/shell/top-bar";
import { UserMenu, UserMenuFallback } from "@/components/shell/user-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";

type Params = LayoutProps<"/servers/[guildId]">["params"];

/** Shell of a server: four floating panels (brand, header, menu, content), the menu in a drawer on small screens. */
export default function GuildLayout({ children, params }: LayoutProps<"/servers/[guildId]">) {
  return (
    <TooltipProvider>
      <AppShell
        brand={
          <Suspense fallback={<GuildSwitcherFallback />}>
            <GuildSwitcher params={params} />
          </Suspense>
        }
        header={
          <Suspense fallback={<HeaderFallback />}>
            <TopBar params={params} />
          </Suspense>
        }
        nav={
          <Suspense fallback={null}>
            <SidebarNav params={params} />
          </Suspense>
        }
        footer={
          <Suspense fallback={<UserMenuFallback />}>
            <UserMenu />
          </Suspense>
        }
      >
        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
          <PermissionLoader params={params}>{children}</PermissionLoader>
        </Suspense>
      </AppShell>
    </TooltipProvider>
  );
}

async function SidebarNav({ params }: Readonly<{ params: Params }>): Promise<ReactNode> {
  const guildId = (await params).guildId;
  const permissions = await getPermissions(guildIdOrNotFound(guildId)).catch(() => null);

  return <NavLinks guildId={guildId} levels={permissions?.levels ?? null} />;
}

/**
 * Starts loading the administrator's permissions without waiting for them: the page renders (and loads its own data) in
 * parallel, and the shield only decides whether to show it. Reads cookies: rendered inside a <Suspense>.
 */
async function PermissionLoader({ params, children }: Readonly<{ params: Params; children: ReactNode }>): Promise<ReactNode> {
  const guildId = guildIdOrNotFound((await params).guildId);
  const permissions = getPermissions(guildId).catch(() => null);

  return (
    <PermissionShield guildId={guildId} permissions={permissions}>
      {children}
    </PermissionShield>
  );
}
