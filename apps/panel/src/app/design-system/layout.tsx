import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { DeveloperGate } from "@/components/shell/developer-gate";
import { V2Root, type ShellNav } from "@/v2";
import { DesignSystemShell } from "./shell";

export const metadata: Metadata = { title: "Design system", robots: { index: false, follow: false } };

const NAV: ShellNav = {
  top: [{ href: "/design-system", label: "Overview", icon: "home" }],
  groups: [
    {
      id: "foundations",
      label: "Foundations",
      items: [
        { href: "/design-system/tokens", label: "Tokens", icon: "sparkle" },
        { href: "/design-system/components", label: "Components", icon: "grid" },
        { href: "/design-system/data", label: "Data and overlays", icon: "chart" },
      ],
    },
  ],
  bottom: [{ href: "/servers", label: "Back to panel", icon: "door" }],
};

/**
 * Living reference of the panel V2 design system (design/panel-v2/AGENTS.md), reserved to the bot's developers.
 * It is the first screen built on the new shell and is the visual check for every V2 component, in both themes.
 */
export default function DesignSystemLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense fallback={null}>
      <DeveloperGate>
        <V2Root panel="dev">
          <DesignSystemShell nav={NAV}>{children}</DesignSystemShell>
        </V2Root>
      </DeveloperGate>
    </Suspense>
  );
}
