import type { Metadata } from "next";
import { Suspense } from "react";
import { CommunityData, CommunityDataFallback } from "@/components/community/community-data";
import { PageMain } from "@/components/shell/page-main";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Community tools" };

export default function CommunityPage({ params }: PageProps<"/servers/[guildId]/manage/community">) {
  return (
    <PageMain>
      <PageHeader
        title="Community tools"
        description="Anonymous suggestions, temporary voice channels and a server log that posts messages, members, voice, roles, channels and emojis. Everything is off until you choose a channel and turn it on."
      />
      <Suspense fallback={<CommunityDataFallback />}>
        <CommunityData params={params} />
      </Suspense>
    </PageMain>
  );
}
