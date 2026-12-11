import type { Metadata } from "next";
import { RolePanelsView } from "@/components/tools/role-panels-view";
import { PageShell } from "@/components/shell/page-shell";
import { getRolePanels } from "@/lib/panel-db/tools/tools";

export const metadata: Metadata = { title: "Roles" };

export default function Page({ params }: PageProps<"/servers/[guildId]/roles">) {
  return (
    <PageShell title="Roles" params={params}>
      {async (guildId) => <RolePanelsView guildId={guildId} data={await getRolePanels(guildId)} />}
    </PageShell>
  );
}
