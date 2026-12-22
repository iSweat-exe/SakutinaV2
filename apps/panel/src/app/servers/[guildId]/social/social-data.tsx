import { GuildPage } from "@/v2/guild-page";
import { getSocial, searchSocialMembers } from "@/lib/panel-db/social/social";
import { SocialView } from "./social-view";

/** The /interact actions, their GIFs and counters. Reads cookies: render it inside <Suspense>. */
export function SocialData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Social"
      header={false}
      description={(serverName) => `${serverName} · Members interact with /interact <type> <target>`}
      load={async (guildId) => {
        const [social, members] = await Promise.all([getSocial(guildId), searchSocialMembers(guildId, "")]);
        return { social, members };
      }}
    >
      {({ social, members }, { guildId, serverName }) => (
        <SocialView guildId={guildId} serverName={serverName} initial={social} members={members} />
      )}
    </GuildPage>
  );
}
