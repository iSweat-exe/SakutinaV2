import type { Metadata } from "next";
import { PageMain } from "@/components/shell/page-main";
import { PageHeader } from "@/components/ui/page-header";
import { RewardsPreview } from "@/components/play/play-preview";

export const metadata: Metadata = { title: "Daily & work" };

export default function RewardsPage() {
  return (
    <PageMain>
      <PageHeader title="Daily & work" description="Claim your daily reward and go to work without leaving the browser. Coming soon." />
      <RewardsPreview />
    </PageMain>
  );
}
