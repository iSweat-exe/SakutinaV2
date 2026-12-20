import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevUptime } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { UptimeView } from "./uptime-view";

export const metadata: Metadata = { title: "Availability · Developer" };

export default function UptimePage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Availability" description="Is the bot answering, and for how long" load={getDevUptime}>
        {(uptime) => <UptimeView uptime={uptime} />}
      </DevPage>
    </Suspense>
  );
}
