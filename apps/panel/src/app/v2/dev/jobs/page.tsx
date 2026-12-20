import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevJobs } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { JobsView } from "./jobs-view";

export const metadata: Metadata = { title: "Background jobs · Developer" };

export default function JobsPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Background jobs" description="Scheduled work the bot runs by itself" load={getDevJobs}>
        {(jobs, now) => <JobsView jobs={jobs} now={now} />}
      </DevPage>
    </Suspense>
  );
}
