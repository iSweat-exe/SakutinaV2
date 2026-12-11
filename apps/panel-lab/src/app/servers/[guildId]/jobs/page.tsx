import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { JobsData, JobsFallback } from "./jobs-data";

export const metadata: Metadata = { title: "Jobs" };

export default function JobsPage({ params }: PageProps<"/servers/[guildId]/jobs">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="Jobs" />
      <Suspense fallback={<JobsFallback />}>
        <JobsData params={params} />
      </Suspense>
    </div>
  );
}
