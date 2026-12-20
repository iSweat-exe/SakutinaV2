import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevShards } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { ShardsView } from "./shards-view";

export const metadata: Metadata = { title: "Shards · Developer" };

export default function ShardsPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Shards" description="How the bot is split across Discord connections" load={getDevShards}>
        {(data, now) => <ShardsView data={data} now={now} />}
      </DevPage>
    </Suspense>
  );
}
