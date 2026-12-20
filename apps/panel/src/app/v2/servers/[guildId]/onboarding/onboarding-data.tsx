import { GuildPage } from "@/v2/guild-page";
import { getOnboarding } from "@/lib/panel-db/tools/tools";
import { OnboardingView } from "./onboarding-view";

/** What a newcomer sees and what leaving members get. Reads cookies: render it inside <Suspense>. */
export function OnboardingData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Onboarding" header={false} description={() => ""} load={getOnboarding}>
      {(onboarding, { guildId, serverName }) => <OnboardingView guildId={guildId} serverName={serverName} onboarding={onboarding} />}
    </GuildPage>
  );
}
