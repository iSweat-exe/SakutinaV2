import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { TicketsData } from "./tickets-data";

export const metadata: Metadata = { title: "Tickets" };

export default function TicketsPage({ params }: PageProps<"/v2/servers/[guildId]/tickets">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <TicketsData params={params} />
    </Suspense>
  );
}
