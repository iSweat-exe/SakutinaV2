import type { Metadata } from "next";
import { AutomationView } from "@/components/automation/automation-view";
import { PageShell } from "@/components/shell/page-shell";
import { getAutomations } from "@/lib/panel-db/automations/automations";

export const metadata: Metadata = { title: "Automation" };

export default function Page({ params }: PageProps<"/servers/[guildId]/automation">) {
  return (
    <PageShell title="Automation" params={params}>
      {async (guildId) => <AutomationView guildId={guildId} data={await getAutomations(guildId)} />}
    </PageShell>
  );
}
