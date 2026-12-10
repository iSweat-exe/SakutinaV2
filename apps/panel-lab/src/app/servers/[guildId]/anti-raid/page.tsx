import type { Metadata } from "next";
import { Suspense } from "react";
import { AntiRaidData, AntiRaidFallback } from "./anti-raid-data";

export const metadata: Metadata = { title: "Anti-Raid" };

export default function AntiRaidPage({ params }: PageProps<"/servers/[guildId]/anti-raid">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Anti-Raid</h1>
      <Suspense fallback={<AntiRaidFallback />}>
        <AntiRaidData params={params} />
      </Suspense>
    </div>
  );
}
