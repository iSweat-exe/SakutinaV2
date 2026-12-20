import { GuildPage } from "@/v2/guild-page";
import { getMemberTimeline } from "@/lib/panel-db/member-timeline/member-timeline";
import { getProfiling } from "@/lib/panel-db/profiling/profiling";
import { HistoryView } from "./history-view";

/** One member's timeline, chosen with `?member=<id>`. Reads cookies: render it inside <Suspense>. */
export function HistoryData({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ guildId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
  return (
    <GuildPage
      params={params}
      title="Member history"
      header={false}
      description={() => ""}
      load={async (guildId) => {
        const requested = (await searchParams).member;
        const memberId = typeof requested === "string" && /^\d{5,25}$/.test(requested) ? requested : null;
        const [timeline, profiling] = await Promise.all([
          memberId ? getMemberTimeline(guildId, memberId) : Promise.resolve(null),
          getProfiling(guildId).catch(() => null),
        ]);
        return { memberId, timeline, members: profiling?.members ?? [] };
      }}
    >
      {({ memberId, timeline, members }, { guildId, serverName }) => (
        <HistoryView
          key={memberId ?? "none"}
          guildId={guildId}
          serverName={serverName}
          memberId={memberId}
          timeline={timeline}
          suggested={members.map((m) => ({
            memberId: m.memberId,
            name: m.name ?? m.username ?? `Member …${m.memberId.slice(-4)}`,
            avatar: m.avatar,
          }))}
        />
      )}
    </GuildPage>
  );
}
