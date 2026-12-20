"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Shell, type ShellNav, type ShellUser } from "@/v2";

/** `/v2/dev/embeds/<name>`: one design on its canvas. */
const EDITOR_ROUTE = /^\/v2\/dev\/embeds\/[^/]+$/;

/** Client edge of the developer shell: the server component above can only pass plain data. */
export function DevShell({ nav, user, children }: Readonly<{ nav: ShellNav; user?: ShellUser; children: ReactNode }>) {
  const pathname = usePathname();

  // The embed editor is a full-screen workspace of its own (its toolbar replaces the sidebar and the page header).
  if (EDITOR_ROUTE.test(pathname)) return children;

  return (
    <Shell nav={nav} brand={{ name: "Sakutina", tag: "DEV" }} user={user} signOutAction="/auth/signout">
      {children}
    </Shell>
  );
}
