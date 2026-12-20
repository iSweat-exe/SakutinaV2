import { GuildPage } from "@/v2/guild-page";
import { getChangelog } from "@/lib/panel-db/changelog/changelog";
import { ChangelogView } from "./changelog-view";

/** The release notes and the announcement setting. Reads cookies: render it inside <Suspense>. */
export async function ChangelogData({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ guildId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
  const requested = Number((await searchParams).page);
  const page = Number.isInteger(requested) && requested >= 1 ? requested : 1;

  return (
    <GuildPage params={params} title="Changelog" header={false} description={() => ""} load={(guildId) => getChangelog(guildId, page)}>
      {(changelog, { guildId, serverName }) => <ChangelogView guildId={guildId} serverName={serverName} changelog={changelog} />}
    </GuildPage>
  );
}
