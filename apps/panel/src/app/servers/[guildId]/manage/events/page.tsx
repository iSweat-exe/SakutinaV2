import type { Metadata } from "next";
import { Suspense } from "react";
import { EventsData, EventsDataFallback } from "@/components/events/events-data";
import { PageMain } from "@/components/shell/page-main";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Random events" };

export default function EventsPage({ params }: PageProps<"/servers/[guildId]/manage/events">) {
  return (
    <PageMain>
      <PageHeader
        title="Random events"
        description="The bot drops coins or XP, asks a math question or starts a game of hangman in a channel you choose, now and then, to keep the server lively. Off until you pick a channel."
      />
      <Suspense fallback={<EventsDataFallback />}>
        <EventsData params={params} />
      </Suspense>
    </PageMain>
  );
}
