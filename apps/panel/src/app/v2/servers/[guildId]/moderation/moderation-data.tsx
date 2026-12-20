import { GuildPage } from "@/v2/guild-page";
import { getModeration } from "@/lib/panel-db/moderation/moderation";
import { ModerationView } from "./moderation-view";

/** Active sanctions and the automatic rules. Reads cookies: render it inside <Suspense>. */
export function ModerationData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Moderation" header={false} description={() => ""} load={getModeration}>
      {(moderation, { guildId, serverName }) => <ModerationView guildId={guildId} serverName={serverName} moderation={moderation} />}
    </GuildPage>
  );
}
