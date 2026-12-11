import type { Metadata } from "next";
import { PageShell } from "@/components/shell/page-shell";
import { SocialView } from "@/components/social/social-view";
import { getSocial, searchSocialMembers } from "@/lib/panel-db/social/social";

export const metadata: Metadata = { title: "Social" };

export default function SocialPage({ params }: PageProps<"/servers/[guildId]/social">) {
  return (
    <PageShell title="Social" params={params}>
      {async (guildId) => {
        const [social, members] = await Promise.all([getSocial(guildId), searchSocialMembers(guildId, "")]);

        return <SocialView guildId={guildId} social={social} members={members} />;
      }}
    </PageShell>
  );
}
