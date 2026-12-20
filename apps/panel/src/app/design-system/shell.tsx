"use client";

import { Shell, type ShellNav } from "@/v2";
import type { ReactNode } from "react";

export function DesignSystemShell({ nav, children }: Readonly<{ nav: ShellNav; children: ReactNode }>) {
  return (
    <Shell nav={nav} brand={{ name: "Sakutina", tag: "DESIGN SYSTEM" }} user={{ name: "Developer", role: "Developer panel" }}>
      {children}
    </Shell>
  );
}
