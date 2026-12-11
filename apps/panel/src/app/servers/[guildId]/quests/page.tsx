import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { QuestsData, QuestsFallback } from "./quests-data";

export const metadata: Metadata = { title: "Quests" };

export default function QuestsPage({ params }: PageProps<"/servers/[guildId]/quests">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="Quests" />
      <Suspense fallback={<QuestsFallback />}>
        <QuestsData params={params} />
      </Suspense>
    </div>
  );
}
