import type { Metadata } from "next";
import { ModulesView } from "@/components/modules/modules-view";
import { PageShell } from "@/components/shell/page-shell";
import { getModules } from "@/lib/panel-db/modules/modules";

export const metadata: Metadata = { title: "Modules" };

export default function ModulesPage({ params }: PageProps<"/servers/[guildId]/modules">) {
  return (
    <PageShell title="Modules" params={params}>
      {async (guildId) => <ModulesView guildId={guildId} modules={await getModules(guildId)} />}
    </PageShell>
  );
}
