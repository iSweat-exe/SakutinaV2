import { GuildPage } from "@/v2/guild-page";
import { getProgressFeatures } from "@/lib/panel-db/achievements/achievements";
import { getJobs } from "@/lib/panel-db/jobs/jobs";
import { JobsView } from "./jobs-view";

/** Jobs settings and each job's levels. Reads cookies: render it inside <Suspense>. */
export function JobsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Jobs"
      header={false}
      load={async (guildId) => {
        const [features, jobs] = await Promise.all([getProgressFeatures(guildId), getJobs(guildId)]);
        return { features, jobs };
      }}
      description={() => ""}
    >
      {({ features, jobs }, { guildId, serverName }) => (
        <JobsView guildId={guildId} serverName={serverName} features={features} jobs={jobs} />
      )}
    </GuildPage>
  );
}
