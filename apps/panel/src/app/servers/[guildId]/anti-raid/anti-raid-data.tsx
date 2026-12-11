import { TriangleAlert } from "runeicons-react";
import { AntiRaidView } from "@/components/anti-raid/anti-raid-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getAntiRaid } from "@/lib/panel-db/anti-raid/anti-raid";

/** Charge Anti-Raid avec la session de l'utilisateur. Lit les cookies : à rendre dans un <Suspense>. */
export async function AntiRaidData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const access = await getPanelAccess(guildId);

  if (access.state !== "granted") {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>{access.state === "denied" ? "Access denied" : "Data unavailable"}</AlertTitle>
        <AlertDescription>
          {access.state === "denied" ? "You do not manage this server." : "The database could not be reached. Try again in a moment."}
        </AlertDescription>
      </Alert>
    );
  }

  const antiRaid = await getAntiRaid(guildId).catch(() => null);

  if (!antiRaid) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>Anti-Raid could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <AntiRaidView guildId={guildId} antiRaid={antiRaid} />;
}

export function AntiRaidFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-56 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
