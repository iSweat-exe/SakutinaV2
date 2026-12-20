import { Releases } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { getMyChangelog } from "@/lib/panel-db/changelog/changelog";

/** What changed in the bot, for a member of the server (read-only). Reads cookies: render it inside <Suspense>. */
export async function MyChangelogData({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ guildId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
  const requested = Number((await searchParams).page);
  const page = Number.isInteger(requested) && requested >= 1 ? requested : 1;

  return (
    <GuildPage
      params={params}
      scope="member"
      title="What's new"
      load={(guildId) => getMyChangelog(guildId, page)}
      description={(serverName) => `${serverName} · What changed in the bot`}
    >
      {(data, { guildId }) => <Releases data={data} base={`/v2/servers/${guildId}/play/changelog`} />}
    </GuildPage>
  );
}
