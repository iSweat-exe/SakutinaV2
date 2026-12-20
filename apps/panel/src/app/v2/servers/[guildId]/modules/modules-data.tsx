import { GuildPage } from "@/v2/guild-page";
import { getModules } from "@/lib/panel-db/modules/modules";
import { ModuleSwitches } from "./module-switches";

/** The bot's big features, each on or off for this server. Reads cookies: render it inside <Suspense>. */
export function ModulesData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Modules" header={false} description={() => ""} load={getModules}>
      {(modules, { guildId, serverName }) => <ModuleSwitches guildId={guildId} serverName={serverName} initial={modules} />}
    </GuildPage>
  );
}
