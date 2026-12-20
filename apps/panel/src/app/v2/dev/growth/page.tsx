import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevGrowth } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { GrowthView } from "./growth-view";

export const metadata: Metadata = { title: "Growth · Developer" };

export default function GrowthPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Growth" description="How many servers and people the bot reaches over time" load={getDevGrowth}>
        {(data) => <GrowthView data={data} />}
      </DevPage>
    </Suspense>
  );
}
