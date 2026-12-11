import { TriangleAlert } from "runeicons-react";
import { AchievementsView } from "@/components/achievements/achievements-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getAchievements, getProgressFeatures } from "@/lib/panel-db/achievements/achievements";

/** Loads the catalogue and the announce channel with the user's session. Reads cookies: render it inside <Suspense>. */
export async function AchievementsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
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

  const [board, features] = await Promise.all([getAchievements(guildId).catch(() => null), getProgressFeatures(guildId).catch(() => null)]);

  if (!board || !features) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The achievements could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <AchievementsView guildId={guildId} board={board} features={features} />;
}

export function AchievementsFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
