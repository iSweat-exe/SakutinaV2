"use client";

import type { ReactNode } from "react";
import { Shell, type ServerChoice, type ShellNav, type ShellUser } from "@/v2";

/** Client edge of the shell: the server component above can only pass plain data. */
export function GuildShell({
  nav,
  servers,
  currentServerId,
  user,
  children,
}: Readonly<{ nav: ShellNav; servers: readonly ServerChoice[]; currentServerId: string; user?: ShellUser; children: ReactNode }>) {
  return (
    <Shell
      nav={nav}
      brand={{ name: "Sakutina" }}
      servers={servers}
      currentServerId={currentServerId}
      allServersHref="/v2/servers"
      user={user}
      signOutAction="/auth/signout"
    >
      {children}
    </Shell>
  );
}
