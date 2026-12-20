import { Banner, Button } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { getModules } from "@/lib/panel-db/modules/modules";
import { getProfiling } from "@/lib/panel-db/profiling/profiling";
import { ProfilingView } from "./profiling-view";

/** Any member in detail: activity, wallet, warnings, inventory. Reads cookies: render it inside <Suspense>. */
export function ProfilingData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Profiling"
      description={(serverName) => `${serverName} · Look at any member in detail`}
      load={async (guildId) => {
        const modules = await getModules(guildId).catch(() => null);
        return {
          off: modules !== null && !modules.profiling,
          profiling: modules && !modules.profiling ? null : await getProfiling(guildId),
        };
      }}
    >
      {({ off, profiling }, { guildId }) =>
        off || !profiling ? (
          <Banner
            tone="warn"
            title="Profiling is off"
            action={
              <Button variant="soft" href={`/v2/servers/${guildId}/modules`}>
                Open Modules
              </Button>
            }
          >
            Member profiles are hidden for this server. The bot still counts activity and keeps it 30 days.
          </Banner>
        ) : (
          <ProfilingView guildId={guildId} profiling={profiling} />
        )
      }
    </GuildPage>
  );
}
