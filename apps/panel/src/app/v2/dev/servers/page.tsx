import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevGuilds } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { ServersView } from "./servers-view";

export const metadata: Metadata = { title: "Servers · Developer" };

export default function ServersPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Servers" description="Where the bot lives, by size and by activity" load={getDevGuilds}>
        {(data) => <ServersView data={data} />}
      </DevPage>
    </Suspense>
  );
}
