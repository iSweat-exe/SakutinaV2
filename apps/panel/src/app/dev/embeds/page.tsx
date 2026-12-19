import type { Metadata } from "next";
import { connection } from "next/server";
import { DevPage } from "@/components/dev/dev-page";
import { EmbedsHome } from "@/components/dev/embeds/embeds-home";
import { embedMode } from "@/lib/embeds/mode";

export const metadata: Metadata = { title: "Embeds · Developer" };

async function EmbedsData() {
  // The mode comes from the runtime environment, never from the build.
  await connection();

  return <EmbedsHome mode={embedMode()} />;
}

export default function EmbedsPage() {
  return (
    <DevPage title="Embeds">
      <EmbedsData />
    </DevPage>
  );
}
