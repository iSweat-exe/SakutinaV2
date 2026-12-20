import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { EventsData } from "./events-data";

export const metadata: Metadata = { title: "Random events" };

export default function EventsPage({ params }: PageProps<"/v2/servers/[guildId]/events">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <EventsData params={params} />
    </Suspense>
  );
}
