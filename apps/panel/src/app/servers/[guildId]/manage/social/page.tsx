import type { Metadata } from "next";
import { Suspense } from "react";
import { PageMain } from "@/components/shell/page-main";
import { SocialData, SocialDataFallback } from "@/components/social/social-data";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Social" };

export default function SocialPage({ params }: PageProps<"/servers/[guildId]/manage/social">) {
  return (
    <PageMain>
      <PageHeader title="Social" description="Hugs, kisses, pat-pats and the other reactions of /interact, their GIFs and their counters. Marriage is shared by every server: only the two spouses can end it, with /marry divorce." />
      <Suspense fallback={<SocialDataFallback />}>
        <SocialData params={params} />
      </Suspense>
    </PageMain>
  );
}
