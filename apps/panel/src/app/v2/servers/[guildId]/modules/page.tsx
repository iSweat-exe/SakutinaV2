import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { ModulesData } from "./modules-data";

export const metadata: Metadata = { title: "Modules" };

export default function ModulesPage({ params }: PageProps<"/v2/servers/[guildId]/modules">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <ModulesData params={params} />
    </Suspense>
  );
}
