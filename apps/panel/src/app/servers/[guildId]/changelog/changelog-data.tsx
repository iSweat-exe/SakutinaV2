import { TriangleAlert } from "runeicons-react";
import { ChangelogList } from "@/components/changelog/changelog-list";
import { ChangelogSettings } from "@/components/changelog/changelog-settings";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getChangelog } from "@/lib/panel-db/changelog/changelog";

/** Loads the changelog settings and one page of release notes with the user's session. Reads cookies: render it inside <Suspense>. */
export async function ChangelogData({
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

  const requested = Number((await searchParams).page);
  const changelog = await getChangelog(guildId, Number.isInteger(requested) && requested >= 1 ? requested : 1).catch(() => null);

  if (!changelog) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The changelog could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ChangelogSettings guildId={guildId} changelog={changelog} />
      <ChangelogList data={changelog} base={`/servers/${guildId}/changelog`} showPosted />
    </div>
  );
}

export function ChangelogFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}
