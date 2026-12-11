import { TriangleAlert } from "runeicons-react";
import { HistoryView } from "@/components/history/history-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getMemberTimeline } from "@/lib/panel-db/member-timeline/member-timeline";

/** Loads the first page of the chosen member's timeline with the user's session. Reads cookies: render it inside <Suspense>. */
export async function HistoryData({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ guildId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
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

  const requested = (await searchParams).member;
  const memberId = typeof requested === "string" && /^\d{5,25}$/.test(requested) ? requested : null;
  const timeline = memberId ? await getMemberTimeline(guildId, memberId).catch(() => null) : null;

  if (memberId && !timeline) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The history could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <HistoryView key={memberId ?? "none"} guildId={guildId} timeline={timeline} />;
}

export function HistoryFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
