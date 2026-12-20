import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { AutomationData } from "./automation-data";

export const metadata: Metadata = { title: "Automation" };

export default function AutomationPage({ params }: PageProps<"/v2/servers/[guildId]/automation">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <AutomationData params={params} />
    </Suspense>
  );
}
