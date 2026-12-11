import { TriangleAlert } from "runeicons-react";
import { QuestsView } from "@/components/quests/quests-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getProgressFeatures } from "@/lib/panel-db/achievements/achievements";
import { getQuests } from "@/lib/panel-db/quests/quests";

/** Loads the quest settings and the community quest with the user's session. Reads cookies: render it inside <Suspense>. */
export async function QuestsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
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

  const [features, quests] = await Promise.all([getProgressFeatures(guildId).catch(() => null), getQuests(guildId).catch(() => null)]);

  if (!features || !quests) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The quests could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <QuestsView guildId={guildId} features={features} quests={quests} />;
}

export function QuestsFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
