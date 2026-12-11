import type { Metadata } from "next";
import { EventsView } from "@/components/events/events-view";
import { PageShell } from "@/components/shell/page-shell";
import { getRandomEvents } from "@/lib/panel-db/events/events";

export const metadata: Metadata = { title: "Random events" };

export default function EventsPage({ params }: PageProps<"/servers/[guildId]/events">) {
  return (
    <PageShell title="Random events" params={params}>
      {async (guildId) => <EventsView guildId={guildId} events={await getRandomEvents(guildId)} />}
    </PageShell>
  );
}
