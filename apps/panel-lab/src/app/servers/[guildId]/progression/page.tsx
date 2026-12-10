import type { Metadata } from "next";
import { Suspense } from "react";
import { ProgressionData, ProgressionFallback } from "./progression-data";

export const metadata: Metadata = { title: "XP & levels" };

export default function ProgressionPage({ params }: PageProps<"/servers/[guildId]/progression">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">XP &amp; levels</h1>
      <Suspense fallback={<ProgressionFallback />}>
        <ProgressionData params={params} />
      </Suspense>
    </div>
  );
}
