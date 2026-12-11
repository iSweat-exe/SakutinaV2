import type { Metadata } from "next";
import Link from "next/link";
import { ProfilingView } from "@/components/profiling/profiling-view";
import { PageShell } from "@/components/shell/page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getModules } from "@/lib/panel-db/modules/modules";
import { getProfiling } from "@/lib/panel-db/profiling/profiling";

export const metadata: Metadata = { title: "Profiling" };

export default function ProfilingPage({ params }: PageProps<"/servers/[guildId]/profiling">) {
  return (
    <PageShell title="Profiling" params={params}>
      {async (guildId) => {
        const modules = await getModules(guildId).catch(() => null);

        if (modules && !modules.profiling) {
          return (
            <Alert>
              <AlertTitle>Profiling is off</AlertTitle>
              <AlertDescription>
                Member profiles are hidden for this server. The bot still counts activity and keeps it 30 days.{" "}
                <Link className="underline" href={`/servers/${guildId}/modules`}>
                  Turn it on in Modules
                </Link>
                .
              </AlertDescription>
            </Alert>
          );
        }

        return <ProfilingView guildId={guildId} profiling={await getProfiling(guildId)} />;
      }}
    </PageShell>
  );
}
