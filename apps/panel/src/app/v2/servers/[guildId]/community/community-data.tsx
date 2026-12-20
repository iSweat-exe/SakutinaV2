import { GuildPage } from "@/v2/guild-page";
import { getCommunity } from "@/lib/panel-db/community/community";
import { CommunityView } from "./community-view";

/** Suggestions, temporary voice channels, server log and the infinite counter. Reads cookies: render it inside <Suspense>. */
export function CommunityData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Community tools" header={false} description={() => ""} load={getCommunity}>
      {(community, { guildId, serverName }) => <CommunityView guildId={guildId} serverName={serverName} community={community} />}
    </GuildPage>
  );
}
