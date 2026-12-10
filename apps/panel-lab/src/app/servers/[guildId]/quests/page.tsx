import type { Metadata } from "next";
import { Suspense } from "react";
import { QuestsData, QuestsFallback } from "./quests-data";

export const metadata: Metadata = { title: "Quests" };

export default function QuestsPage({ params }: PageProps<"/servers/[guildId]/quests">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Quests</h1>
      <Suspense fallback={<QuestsFallback />}>
        <QuestsData params={params} />
      </Suspense>
    </div>
  );
}
