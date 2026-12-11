import { AchievementList } from "@/components/achievements/achievement-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getMyAchievements } from "@/lib/panel-db/achievements/achievements";
import { PanelForbiddenError } from "@/lib/panel-db/errors";

/** The signed-in member's own achievements (read-only). The database checks they belong to the server. Reads cookies: render it inside <Suspense>. */
export async function MyAchievementsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const result = await getMyAchievements(guildId).then(
    (board) => ({ board }),
    (error: unknown) => ({ error }),
  );

  if ("error" in result) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{result.error instanceof PanelForbiddenError ? "Not a member" : "Data unavailable"}</AlertTitle>
        <AlertDescription>
          {result.error instanceof PanelForbiddenError
            ? "You are not a member of this server, or the bot has not seen you yet."
            : "Your achievements could not be loaded. Try again in a moment."}
        </AlertDescription>
      </Alert>
    );
  }

  const unlocked = result.board.items.filter((item) => item.unlockedAt !== null).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {unlocked} of {result.board.items.length} unlocked. Secret achievements show their name once you have unlocked them.
      </p>
      <AchievementList items={result.board.items} members={result.board.members} mine />
    </div>
  );
}

export function MyAchievementsFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-6 w-64" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
