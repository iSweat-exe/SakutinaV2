import { GuildPage } from "@/v2/guild-page";
import { getProgress } from "@/lib/panel-db/progress/progress";
import { ProgressionView } from "./progression-view";

/** How members earn XP, what a level pays and who leads. Reads cookies: render it inside <Suspense>. */
export function ProgressionData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="XP & levels" header={false} description={() => ""} load={getProgress}>
      {(progress, { guildId, serverName }) => <ProgressionView guildId={guildId} serverName={serverName} progress={progress} />}
    </GuildPage>
  );
}
