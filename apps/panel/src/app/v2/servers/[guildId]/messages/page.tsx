import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { MessagesData } from "./messages-data";

export const metadata: Metadata = { title: "Messages" };

export default function MessagesPage({ params }: PageProps<"/v2/servers/[guildId]/messages">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <MessagesData params={params} />
    </Suspense>
  );
}
