import type { Metadata } from "next";
import { Suspense } from "react";
import { MyJobsData, MyJobsFallback } from "./my-jobs-data";

export const metadata: Metadata = { title: "My jobs" };

export default function MyJobsPage({ params }: PageProps<"/servers/[guildId]/play/jobs">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">My jobs</h1>
      <Suspense fallback={<MyJobsFallback />}>
        <MyJobsData params={params} />
      </Suspense>
    </div>
  );
}
