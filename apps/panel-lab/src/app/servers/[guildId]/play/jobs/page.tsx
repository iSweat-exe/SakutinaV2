import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { MyJobsData, MyJobsFallback } from "./my-jobs-data";

export const metadata: Metadata = { title: "My jobs" };

export default function MyJobsPage({ params }: PageProps<"/servers/[guildId]/play/jobs">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="My jobs" />
      <Suspense fallback={<MyJobsFallback />}>
        <MyJobsData params={params} />
      </Suspense>
    </div>
  );
}
