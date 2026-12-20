import { getAutomations } from "@/lib/panel-db/automations/automations";
import { GuildPage } from "@/v2/guild-page";
import { AutomationList } from "@/v2/automation/list-view";

/** The server's automations. Reads cookies: render it inside <Suspense>. */
export function AutomationData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Automation" header={false} description={() => ""} load={getAutomations}>
      {(data, { guildId, serverName }) => <AutomationList guildId={guildId} serverName={serverName} data={data} />}
    </GuildPage>
  );
}
