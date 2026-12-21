"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Shell, type ServerChoice, type ShellNav, type ShellUser } from "@/v2";

/** `/servers/<id>/automation/<automation id or "new">`: one automation on its canvas. */
const EDITOR_ROUTE = /^\/servers\/[^/]+\/automation\/[^/]+$/;

/** Client edge of the shell: the server component above can only pass plain data. */
export function GuildShell({
  nav,
  servers,
  currentServerId,
  user,
  version,
  children,
}: Readonly<{
  nav: ShellNav;
  servers: readonly ServerChoice[];
  currentServerId: string;
  user?: ShellUser;
  version: ReactNode;
  children: ReactNode;
}>) {
  // The automation editor is a full-screen workspace of its own (its toolbar replaces the sidebar and the page header).
  if (EDITOR_ROUTE.test(usePathname())) return children;

  return (
    <Shell
      nav={nav}
      brand={{ name: "Sakutina", version }}
      servers={servers}
      currentServerId={currentServerId}
      allServersHref="/servers"
      user={user}
      signOutAction="/auth/signout"
    >
      {children}
    </Shell>
  );
}
