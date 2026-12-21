import { Suspense, type ReactNode } from "react";
import { DeveloperGate } from "@/components/shell/developer-gate";
import { getIsSupreme } from "@/lib/panel-db/permissions/permissions";
import { getPanelUser } from "@/lib/user";
import { Skeleton, V2Root } from "@/v2";
import { BotVersion } from "@/v2/bot-version";
import { buildDevNav } from "@/v2/dev-nav";
import { DevShell } from "./dev-shell";

/** V2 shell of the developer area: reserved to the Discord application's team, separate from every server. */
export default function V2DevLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense
      fallback={
        <V2Root panel="dev">
          <div style={{ padding: 48, display: "flex", flexDirection: "column", gap: 16 }}>
            <Skeleton width={240} height={32} />
            <Skeleton height={160} />
          </div>
        </V2Root>
      }
    >
      <DevFrame>{children}</DevFrame>
    </Suspense>
  );
}

/** Reads cookies: rendered inside a <Suspense>. */
async function DevFrame({ children }: Readonly<{ children: ReactNode }>) {
  const [supreme, user] = await Promise.all([getIsSupreme().catch(() => false), getPanelUser()]);

  return (
    <V2Root panel="dev">
      <DevShell
        nav={buildDevNav(supreme)}
        version={
          <Suspense fallback={<small className="ver">{"\u00a0"}</small>}>
            <BotVersion />
          </Suspense>
        }
        user={user ? { name: user.name, role: "Developer", avatarUrl: user.avatarUrl ?? undefined } : undefined}
      >
        <DeveloperGate>{children}</DeveloperGate>
      </DevShell>
    </V2Root>
  );
}
