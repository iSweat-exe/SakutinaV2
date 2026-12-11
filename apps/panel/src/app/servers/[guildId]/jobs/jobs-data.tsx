import { TriangleAlert } from "runeicons-react";
import { JobsView } from "@/components/jobs/jobs-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getProgressFeatures } from "@/lib/panel-db/achievements/achievements";
import { getJobs } from "@/lib/panel-db/jobs/jobs";

/** Loads the job settings and catalogue with the user's session. Reads cookies: render it inside <Suspense>. */
export async function JobsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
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

  const [features, jobs] = await Promise.all([getProgressFeatures(guildId).catch(() => null), getJobs(guildId).catch(() => null)]);

  if (!features || !jobs) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The jobs could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <JobsView guildId={guildId} features={features} jobs={jobs} />;
}

export function JobsFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
