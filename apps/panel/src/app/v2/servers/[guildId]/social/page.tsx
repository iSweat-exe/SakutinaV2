import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { SocialData } from "./social-data";

export const metadata: Metadata = { title: "Social" };

export default function SocialPage({ params }: PageProps<"/v2/servers/[guildId]/social">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <SocialData params={params} />
    </Suspense>
  );
}
