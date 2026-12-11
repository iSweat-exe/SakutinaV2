import type { Metadata } from "next";
import { OnboardingView } from "@/components/tools/onboarding-view";
import { PageShell } from "@/components/shell/page-shell";
import { getOnboarding } from "@/lib/panel-db/tools/tools";

export const metadata: Metadata = { title: "Onboarding" };

export default function Page({ params }: PageProps<"/servers/[guildId]/onboarding">) {
  return (
    <PageShell title="Onboarding" params={params}>
      {async (guildId) => <OnboardingView guildId={guildId} onboarding={await getOnboarding(guildId)} />}
    </PageShell>
  );
}
