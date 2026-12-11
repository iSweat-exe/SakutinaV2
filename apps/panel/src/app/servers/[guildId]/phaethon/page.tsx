import type { Metadata } from "next";
import { PhaethonView } from "@/components/phaethon/phaethon-view";
import { PageShell } from "@/components/shell/page-shell";
import { getPhaethon } from "@/lib/panel-db/phaethon/phaethon";

export const metadata: Metadata = { title: "Phaethon" };

export default function PhaethonPage({ params }: PageProps<"/servers/[guildId]/phaethon">) {
  return (
    <PageShell title="Phaethon" params={params}>
      {async (guildId) => <PhaethonView guildId={guildId} phaethon={await getPhaethon(guildId)} />}
    </PageShell>
  );
}
