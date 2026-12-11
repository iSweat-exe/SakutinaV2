import type { Metadata } from "next";
import { CasinoView } from "@/components/casino/casino-view";
import { PageShell } from "@/components/shell/page-shell";
import { getCasino } from "@/lib/panel-db/casino/casino";
import { getModules } from "@/lib/panel-db/modules/modules";

export const metadata: Metadata = { title: "Casino" };

export default function CasinoPage({ params }: PageProps<"/servers/[guildId]/casino">) {
  return (
    <PageShell title="Casino" params={params}>
      {async (guildId) => {
        const [casino, modules] = await Promise.all([getCasino(guildId), getModules(guildId)]);

        return <CasinoView guildId={guildId} casino={casino} modules={modules} />;
      }}
    </PageShell>
  );
}
