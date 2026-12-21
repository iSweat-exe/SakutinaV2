import { GuildPage } from "@/v2/guild-page";
import { getVerification } from "@/lib/panel-db/verification/verification";
import { VerificationView } from "./verification-view";

/** Anti-bot verification gates and the latest verifications. Reads cookies: render it inside <Suspense>. */
export function VerificationData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Verification" header={false} description={() => ""} load={getVerification}>
      {(verification, { guildId, serverName }) => (
        <VerificationView guildId={guildId} serverName={serverName} verification={verification} />
      )}
    </GuildPage>
  );
}
