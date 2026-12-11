import { MyJobsView } from "@/components/jobs/my-jobs-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelForbiddenError } from "@/lib/panel-db/errors";
import { getMyJobs } from "@/lib/panel-db/jobs/jobs";

/** The signed-in member's own jobs (read-only). The database checks they belong to the server. Reads cookies: render it inside <Suspense>. */
export async function MyJobsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const result = await getMyJobs(guildId).then(
    (jobs) => ({ jobs }),
    (error: unknown) => ({ error }),
  );

  if ("error" in result) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{result.error instanceof PanelForbiddenError ? "Not a member" : "Data unavailable"}</AlertTitle>
        <AlertDescription>
          {result.error instanceof PanelForbiddenError
            ? "You are not a member of this server, or the bot has not seen you yet."
            : "Your jobs could not be loaded. Try again in a moment."}
        </AlertDescription>
      </Alert>
    );
  }

  return <MyJobsView jobs={result.jobs} />;
}

export function MyJobsFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-6 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
