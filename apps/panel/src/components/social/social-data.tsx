import { AccessNotice } from "@/components/shell/access-notice";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getSocial, searchSocialMembers } from "@/lib/panel-db/social/social";
import { SocialView } from "./social-view";

/**
 * Loads one server's social module and the members who received the most interactions with the signed-in user's
 * session, then hands plain props to the client view. Reads cookies and the route: render it in <Suspense>.
 */
export async function SocialData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const access = await getPanelAccess(guildId);

  if (access.state !== "granted") {
    return <AccessNotice state={access.state} />;
  }

  const loaded = await Promise.all([getSocial(guildId), searchSocialMembers(guildId, "")]).catch(() => null);

  if (!loaded) {
    return <AccessNotice state="unavailable" />;
  }

  const [social, members] = loaded;

  return <SocialView guildId={guildId} social={social} members={members} />;
}

export function SocialDataFallback() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))]">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[104px] rounded-2xl border border-line bg-card" />
        ))}
      </div>
      <div className="h-[420px] rounded-2xl border border-line bg-card" />
    </div>
  );
}
