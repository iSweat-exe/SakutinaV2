import { GuildPage } from "@/v2/guild-page";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { getInvites } from "@/lib/panel-db/invites/invites";
import { InvitesView } from "./invites-view";

/** Who invited how many members. Reads cookies: render it inside <Suspense>. */
export function InvitesData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Invites" header={false} description={() => ""} load={getInvites}>
      {(invites, { guildId, serverName }) => (
        <InvitesView
          guildId={guildId}
          serverName={serverName}
          initial={invites}
          avatars={Object.fromEntries(
            invites.inviters.map((inviter) => [inviter.memberId, memberAvatarUrl(inviter.memberId, inviter.avatar)]),
          )}
        />
      )}
    </GuildPage>
  );
}
