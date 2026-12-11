import { ChangelogList } from "@/components/changelog/changelog-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getMyChangelog } from "@/lib/panel-db/changelog/changelog";
import { PanelForbiddenError } from "@/lib/panel-db/errors";

/** What's new, for a member of the server (read-only). Reads cookies: render it inside <Suspense>. */
export async function MyChangelogData({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ guildId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const requested = Number((await searchParams).page);
  const result = await getMyChangelog(guildId, Number.isInteger(requested) && requested >= 1 ? requested : 1).then(
    (data) => ({ data }),
    (error: unknown) => ({ error }),
  );

  if ("error" in result) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{result.error instanceof PanelForbiddenError ? "Not a member" : "Data unavailable"}</AlertTitle>
        <AlertDescription>
          {result.error instanceof PanelForbiddenError
            ? "You are not a member of this server, or the bot has not seen you yet."
            : "The changelog could not be loaded. Try again in a moment."}
        </AlertDescription>
      </Alert>
    );
  }

  return <ChangelogList data={result.data} base={`/servers/${guildId}/play/changelog`} />;
}

export function MyChangelogFallback() {
  return <Skeleton className="h-64 w-full" />;
}
