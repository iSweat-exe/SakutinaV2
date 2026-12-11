import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { MyQuestsData, MyQuestsFallback } from "./my-quests-data";

export const metadata: Metadata = { title: "My quests" };

export default function MyQuestsPage({ params }: PageProps<"/servers/[guildId]/play/quests">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="My quests" />
      <Suspense fallback={<MyQuestsFallback />}>
        <MyQuestsData params={params} />
      </Suspense>
    </div>
  );
}
