import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { OnboardingData } from "./onboarding-data";

export const metadata: Metadata = { title: "Onboarding" };

export default function OnboardingPage({ params }: PageProps<"/v2/servers/[guildId]/onboarding">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <OnboardingData params={params} />
    </Suspense>
  );
}
