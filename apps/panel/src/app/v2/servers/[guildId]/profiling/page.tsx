import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { ProfilingData } from "./profiling-data";

export const metadata: Metadata = { title: "Profiling" };

export default function ProfilingPage({ params }: PageProps<"/v2/servers/[guildId]/profiling">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <ProfilingData params={params} />
    </Suspense>
  );
}
