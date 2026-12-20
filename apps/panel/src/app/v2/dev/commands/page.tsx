import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevCommands } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { CommandsView } from "./commands-view";

export const metadata: Metadata = { title: "Commands · Developer" };

export default function CommandsPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Commands" description="What members run, how fast it answers, and what nobody uses" load={getDevCommands}>
        {(data) => <CommandsView data={data} />}
      </DevPage>
    </Suspense>
  );
}
