import type { Metadata } from "next";
import { CustomMessagesView } from "@/components/tools/custom-messages-view";
import { PageShell } from "@/components/shell/page-shell";
import { getCustomMessages } from "@/lib/panel-db/tools/tools";

export const metadata: Metadata = { title: "Messages" };

export default function Page({ params }: PageProps<"/servers/[guildId]/messages">) {
  return (
    <PageShell title="Messages" params={params}>
      {async (guildId) => <CustomMessagesView guildId={guildId} data={await getCustomMessages(guildId)} />}
    </PageShell>
  );
}
