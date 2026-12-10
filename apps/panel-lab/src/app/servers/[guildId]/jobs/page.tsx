import type { Metadata } from "next";
import { Suspense } from "react";
import { JobsData, JobsFallback } from "./jobs-data";

export const metadata: Metadata = { title: "Jobs" };

export default function JobsPage({ params }: PageProps<"/servers/[guildId]/jobs">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Jobs</h1>
      <Suspense fallback={<JobsFallback />}>
        <JobsData params={params} />
      </Suspense>
    </div>
  );
}
