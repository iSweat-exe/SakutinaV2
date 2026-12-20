import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { InvitesData } from "./invites-data";

export const metadata: Metadata = { title: "Invites" };

export default function InvitesPage({ params }: PageProps<"/v2/servers/[guildId]/invites">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <InvitesData params={params} />
    </Suspense>
  );
}
