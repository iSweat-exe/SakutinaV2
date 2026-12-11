import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { ChangelogData, ChangelogFallback } from "./changelog-data";

export const metadata: Metadata = { title: "Changelog" };

export default function ChangelogPage({ params, searchParams }: PageProps<"/servers/[guildId]/changelog">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="Changelog" />
      <Suspense fallback={<ChangelogFallback />}>
        <ChangelogData params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
