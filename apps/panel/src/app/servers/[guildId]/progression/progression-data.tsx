import { TriangleAlert } from "runeicons-react";
import { ProgressionView } from "@/components/progression/progression-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getProgress } from "@/lib/panel-db/progress/progress";

/** Loads the progression settings with the user's session. Reads cookies: render it inside <Suspense>. */
export async function ProgressionData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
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

  const progress = await getProgress(guildId).catch(() => null);

  if (!progress) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The progression settings could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <ProgressionView guildId={guildId} progress={progress} />;
}

export function ProgressionFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
