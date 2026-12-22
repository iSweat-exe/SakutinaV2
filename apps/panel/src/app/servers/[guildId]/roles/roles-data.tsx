import { GuildPage } from "@/v2/guild-page";
import { getRolePanels } from "@/lib/panel-db/tools/tools";
import { RolesView } from "./roles-view";

/** Role menus and the roles given on arrival. Reads cookies: render it inside <Suspense>. */
export function RolesData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Roles"
      header={false}
      description={(serverName) => `${serverName} · Let members pick their own roles`}
      load={getRolePanels}
    >
      {(data, { guildId, serverName }) => <RolesView guildId={guildId} serverName={serverName} data={data} />}
    </GuildPage>
  );
}
