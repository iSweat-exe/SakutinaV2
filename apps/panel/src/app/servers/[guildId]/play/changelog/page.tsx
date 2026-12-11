import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { MyChangelogData, MyChangelogFallback } from "./my-changelog-data";

export const metadata: Metadata = { title: "What's new" };

export default function MyChangelogPage({ params, searchParams }: PageProps<"/servers/[guildId]/play/changelog">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="What's new" />
      <Suspense fallback={<MyChangelogFallback />}>
        <MyChangelogData params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
