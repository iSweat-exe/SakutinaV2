import type { Metadata } from "next";
import { Suspense } from "react";
import { MyQuestsData, MyQuestsFallback } from "./my-quests-data";

export const metadata: Metadata = { title: "My quests" };

export default function MyQuestsPage({ params }: PageProps<"/servers/[guildId]/play/quests">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">My quests</h1>
      <Suspense fallback={<MyQuestsFallback />}>
        <MyQuestsData params={params} />
      </Suspense>
    </div>
  );
}
