import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevBugs } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { BugsView } from "./bugs-view";

export const metadata: Metadata = { title: "Bug reports · Developer" };

export default function BugsPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Bug reports" description="What members reported from the bot" load={getDevBugs}>
        {(bugs) => <BugsView initial={bugs} />}
      </DevPage>
    </Suspense>
  );
}
