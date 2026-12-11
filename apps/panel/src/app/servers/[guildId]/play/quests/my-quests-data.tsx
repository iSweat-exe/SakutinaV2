import { MyQuestsView } from "@/components/quests/my-quests-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelForbiddenError } from "@/lib/panel-db/errors";
import { getMyQuests } from "@/lib/panel-db/quests/quests";

/** The signed-in member's own quests (read-only). The database checks they belong to the server. Reads cookies: render it inside <Suspense>. */
export async function MyQuestsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const result = await getMyQuests(guildId).then(
    (quests) => ({ quests }),
    (error: unknown) => ({ error }),
  );

  if ("error" in result) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{result.error instanceof PanelForbiddenError ? "Not a member" : "Data unavailable"}</AlertTitle>
        <AlertDescription>
          {result.error instanceof PanelForbiddenError
            ? "You are not a member of this server, or the bot has not seen you yet."
            : "Your quests could not be loaded. Try again in a moment."}
        </AlertDescription>
      </Alert>
    );
  }

  return <MyQuestsView quests={result.quests} />;
}

export function MyQuestsFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
