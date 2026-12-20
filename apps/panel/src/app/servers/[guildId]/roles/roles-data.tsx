import { GuildPage } from "@/v2/guild-page";
import { getRolePanels } from "@/lib/panel-db/tools/tools";
import { RolesView } from "./roles-view";

/** Role menus: messages with buttons where members take or give back a role. Reads cookies: render it inside <Suspense>. */
export function RolesData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Roles"
      description={(serverName) => `${serverName} · Let members pick their own roles`}
      load={getRolePanels}
    >
      {(data, { guildId }) => (
        // A new key after a creation or a deletion rebuilds the view from the fresh list.
        <RolesView key={data.panels.map((panel) => panel.id).join(",")} guildId={guildId} data={data} />
      )}
    </GuildPage>
  );
}
