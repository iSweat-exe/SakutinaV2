"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { use, type ReactNode } from "react";
import { Eye, Lock } from "runeicons-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AREA_INFO, areaOfPath } from "@/lib/panel-db/permissions/areas";
import type { Permissions } from "@/lib/panel-db/permissions/permissions-schema";

/**
 * Applies the supreme administrator's permissions to the page being shown: a locked area replaces the page with a notice,
 * a view-only area gets a banner. This is only what the panel shows: the database refuses the reads and writes of a
 * locked area whatever this renders. `permissions` is `null` when it could not be loaded (the page then shows as usual).
 */
export function PermissionShield({
  guildId,
  permissions,
  children,
}: Readonly<{ guildId: string; permissions: Promise<Permissions | null>; children: ReactNode }>) {
  const resolved = use(permissions);
  const area = areaOfPath(usePathname());
  const level = resolved && area ? resolved.levels[area] : "manage";

  if (!area || level === "manage") {
    return children;
  }

  const { label } = AREA_INFO[area];

  if (level === "none") {
    return (
      <Alert>
        <Lock />
        <AlertTitle>{label} is locked for you</AlertTitle>
        <AlertDescription>
          <p>The panel&apos;s supreme administrator has not given you access to this section on this server.</p>
          <Button asChild variant="outline" size="sm" className="mt-2">
            <Link href={`/servers/${guildId}/dashboard`}>Back to the dashboard</Link>
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Alert>
        <Eye />
        <AlertTitle>View only</AlertTitle>
        <AlertDescription>You can look at {label.toLowerCase()} but not change it: anything you try to save is refused.</AlertDescription>
      </Alert>
      {children}
    </div>
  );
}
