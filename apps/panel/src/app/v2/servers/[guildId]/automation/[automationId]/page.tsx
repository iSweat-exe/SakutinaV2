import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { EditorData } from "./editor-data";

export const metadata: Metadata = { title: "Automation editor" };

export default function AutomationEditorPage({ params, searchParams }: PageProps<"/v2/servers/[guildId]/automation/[automationId]">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <EditorData params={params} searchParams={searchParams} />
    </Suspense>
  );
}
