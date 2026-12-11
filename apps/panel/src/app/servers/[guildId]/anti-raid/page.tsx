import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { AntiRaidData, AntiRaidFallback } from "./anti-raid-data";

export const metadata: Metadata = { title: "Anti-Raid" };

export default function AntiRaidPage({ params }: PageProps<"/servers/[guildId]/anti-raid">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="Anti-Raid" />
      <Suspense fallback={<AntiRaidFallback />}>
        <AntiRaidData params={params} />
      </Suspense>
    </div>
  );
}
