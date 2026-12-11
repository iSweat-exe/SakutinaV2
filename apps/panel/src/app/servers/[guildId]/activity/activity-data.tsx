import { TriangleAlert } from "runeicons-react";
import { ActivityView } from "@/components/activity/activity-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getActivityRooms } from "@/lib/panel-db/activity-rooms/activity-rooms";

/** Loads the Activity rooms open right now with the user's session. Reads cookies: render it inside <Suspense>. */
export async function ActivityData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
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

  const activity = await getActivityRooms(guildId).catch(() => null);

  if (!activity) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The Activity state could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <ActivityView activity={activity} />;
}

export function ActivityFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-56 w-full" />
    </div>
  );
}
